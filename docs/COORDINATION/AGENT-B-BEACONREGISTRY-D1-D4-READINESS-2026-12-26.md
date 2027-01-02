# BeaconRegistry D1–D4 Design Readiness — 2026-12-26

**Classification:** DESIGN CONSOLIDATION / READ-ONLY SOURCE AUDIT / DOCS-ONLY PROPOSAL  
**Issue:** [#49 — Authenticated per-round BeaconRegistry identity and publisher-bound lifecycle](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49)  
**Related decision:** [#48 — Aiken V3 primary migration candidate](https://github.com/LiberoNuvola/Immortal-Protocol/issues/48)  
**Original design baseline:** `work/immortal-green-closure @ 45d8d041e84fecd4585d4361592a7319c596173b`  
**Latest shared-branch follow-up reviewed (test-only ABI probe):** [`work/immortal-green-closure @ eea01afb9f4ab38268cbfafe661c70193fd64c35`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/eea01afb9f4ab38268cbfafe661c70193fd64c35)  
**Implementation status:** NOT AUTHORIZED  
**Deployment status:** NOT AUTHORIZED  
**Scope:** This document consolidates the D1–D4 architecture and source gaps. It does not modify on-chain code, ABI, parameters, workflows, wallet state, or ledger state.

---

## 1. Executive disposition

The Aiken V3 SyncBeacon authenticity failure is a real P0 security property failure, not a harness/setup failure. Cardano Integration Lab run #3135 was executed against commit `004c7c484a481fd134ad60da5c772e07e3dec98a`, the head of PR #68 branch `agent-b/reveal-queue-collateral-scope-fix-2026-12-25`. PR #68 was based on `work/immortal-green-closure` at `45d8d041e84fecd4585d4361592a7319c596173b`, which is also the shared-branch base recorded for this readiness audit. Thus #3135 is exact evidence for the tested PR #68 head, not a run on the later PR #70 document commit.

Evidence:
- Run [#3135](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51828899995), commit `004c7c484a481fd134ad60da5c772e07e3dec98a`.
- Artifact ID `17867402353`, SHA-256 `159ca2e980f7911bd32f745e312ee85380be1a7cc158bc2597734a641aa9442c`.
- Fake Ready reference: `ad6e2694327539e1134bfb328748641e7351101567142e8880ed943334c93c4f#15`.
- Creation metadata: `registryValidatorAttached=false`, `registryValidatorExecuted=false`, `authenticatedProvenance=false`.
- Accepted SyncBeacon transaction: `f0f2b212e9a488768dac266084b0692c7ec57bf4dc8d0f4bd8606f2ffe38ccb8`.
- JEV: `AIKEN.SYNC_BEACON.FAKE_READY_AUTHENTICITY = FAIL`.

The central design conclusion is:

> A per-round identity token can prove that a Registry instance was created through the authorized Factory path. It cannot, by itself, prove that the round target was correctly selected or that the application rules authorizing that target were canonically adopted.

The design therefore has three independent security layers:

1. **Governance/configuration authenticity (G1):** the ledger-verifiable adopted PRE-RICH rules/configuration that authorizes the application policy and target-selection rule.
2. **Target authenticity/canonicality (G2):** the independently verifiable derivation of the exact `BeaconTarget`, including the meaning and source of `mainchainRef`.
3. **Registry uniqueness and lifecycle (D1–D3):** a Factory state-thread identity, one per-round identity asset, authenticated Pending creation, and token-preserving publication.

D4 then defines the compatibility and migration boundary.

**Overall disposition: DESIGN CANDIDATE / NOT IMPLEMENTATION-READY.** D1 has a preferred uniqueness architecture, but G1 and G2 remain blocked. D2 and D3 have clear acceptance contracts but are not implemented in the Aiken V3 package. D4's legacy-state migration policy remains open. The newer exact-head local-Yaci characterization in run [#3147](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53094388933) reproduces the unauthenticated fake-Ready acceptance on commit `181c2d83e040e2daeac4f76c2ff27f5f425b0d68`, which is not the PR #70 document head; see §10.46.

## 2. Normative and architectural constraints

The following are retained; this design does not reopen them:

- Issue #48 selects the isolated **Aiken V3 package as the primary PrizeValidator migration candidate**. Haskell V2 `PrizeValidator` remains its differential reference and Haskell PrizeValidator size-optimization experiments remain frozen. This does not automatically replace the separately active Haskell V2 `BeaconRegistry` spending validator or `MintPolicy` ticket-minting policy; both remain in the current application path until separately qualified replacements/remediation are approved. The checked-in TypeScript loader also still imports the generated `prizeValidatorFactoryJson` artifact as Plutus V2; this is an unresolved dependency-rebinding/integration gap, not a reversal of the Aiken V3 decision.
- Round execution must remain permissionless and automatic. Any eligible participant may submit a valid OpenRound transaction. The transaction submitter is not the authority.
- No per-round privileged signer, `RoundDefinitionAuthority` PKH, B1 publisher, relayer, keeper, maintainer wallet, API, server, or manual approval may authorize OpenRound.
- A one-shot seed may establish a Factory identity at bootstrap only. It must not create continuing admin, pause, upgrade, target-selection, mint, or recovery authority.
- B1, B2 and B3 are autonomous assurance profiles, each with its own complete collection/attestation, verification, acceptance and evidence path. B1 must operate without B2/B3; B2 must operate without B3; B3 remains an independent higher-assurance path. A B1-only first deployment is a bounded rollout, not a permanent system-wide or Factory-lifetime restriction. For each new round, the selected profile is governed by the canonical adopted namespace policy; after opening, the profile and evidence contract are immutable. B1 publisher trust, B2 attestation and B3 publisher-independent Materios canonicality remain distinct and may not be inferred from one another.
- The seven-field `BeaconRegistryDatum` should remain unchanged if identity can be carried in `Value`. `GameRoundCommitment` remains off-chain under the current schema and must not be represented as ledger-authenticated.
- No changes to V3 carrier, Reveal semantics, economic invariants, 500×, KA/KC/KD, EEV/USDM authority, R1/Kc, or B1 PrizePool bindings are in scope.

The governance specification freezes the decision semantics: eligible ledger entities at a deterministic snapshot; linear PRE weight `V(P)=P`; direct, non-recursive, weight-conserving delegation; 25% quorum; ordinary approval strictly greater than 50% of Yes+No; abstention counts for quorum only; finite review/voting/finality windows; and separate finalization, adoption, conformance, and canonicalization. The missing work is ledger authentication and completeness, not a reason to change those rules.

## 3. D1 — Per-round identity and issuance

### 3.1 Preferred technical candidate: one Factory STT per deployment namespace

Use one authenticated Factory state UTxO per PRE-RICH game/deployment namespace.

- Bootstrap exactly one Factory thread token through a one-shot, pinned seed reference.
- The Factory's state-thread validator/policy is the single namespace for the Factory token and per-round identity assets. An Aiken V3 multi-purpose STT design is a candidate and must be proved with actual serialization, hash, and ledger tests before adoption.
- A successful OpenRound consumes the unique Factory state UTxO, validates the canonical application configuration and target proof, advances the Factory state, mints exactly one per-round identity token, and creates exactly one Pending Registry output carrying that token.
- The Factory thread token quantity remains exactly one in exactly one continuing Factory state output. No duplicate, burn, substitute, or unexpected mint entry is allowed.
- Registry UTxOs remain one-per-round and independent after creation. Only the act of opening rounds is serialized. Registry publication for already-open rounds must not require consuming the shared Factory UTxO.
- A race between submitters is resolved by eUTXO consumption: at most one transaction can consume a given Factory predecessor. Any participant can rebuild against the new state; no keeper key or allowlist is introduced.

The Factory policy ID supplies the deployment namespace. A domain-separated round token name derived from the numeric round is a candidate, but the exact encoding, hash domain, and golden vectors are not adopted by this document.

This matches the compatibility constraint found in the repository: current worker/DApp selection groups Registry entries primarily by numeric round. The safe v1 boundary is therefore **one Factory/Registry namespace per game deployment**. Multiple games must not share one Factory namespace while consumers still select by numeric round alone.

**Per-round profile selection does not create per-profile round sequences.** The Factory identity/lifetime identifies the logical namespace and its single monotonic round cursor. Trust profile is selected independently for each new round within the adopted policy. A B1-only first rollout may configure only B1 as allowed, but a future policy may permit B2/B3 without creating unrelated B1/B2/B3 Factory state threads. Profile-specific validators, scripts or Registry paths, if required, must remain subordinate to the same namespace sequencing/uniqueness mechanism. Three independent per-profile Factory STTs that can issue the same numeric round are prohibited unless another independently proven mechanism prevents cross-profile duplicate issuance.

The chosen profile, policy/config version, target and evidence contract must be immutably bound to the round identity/Registry in a way every consumer can verify. The exact non-circular topology and representation remain open design work: this paragraph does not select token-name encoding, add a datum field, change the seven-field ABI, or prescribe a script topology.

### 3.2 What the Factory does not prove

The Factory STT proves state continuity and unique issuance within its own namespace. It does not prove:
- that the PRE-RICH application rules were adopted through the frozen GOV lifecycle;
- that a PRE snapshot is authentic and complete;
- that the chosen Materios checkpoint is canonical for the round;
- that `mainchainRef` was not selected by a caller, publisher, or keeper.

The Factory must therefore consume authenticated G1 configuration and G2 target inputs. A submitter-supplied target, off-chain Haskell replay, JSON object, signed server response, bare hash, or API result is not sufficient.

### 3.3 Bootstrap boundary

The existing `PRE-RICH/onchain/GenesisCarrierMintPolicy.hs` is a one-shot seed-reference precedent, not an already qualified Aiken Factory implementation. It demonstrates single-use mint authorization but does not independently prove correct placement or the truth of an arbitrary initial datum.

The Factory bootstrap must separately bind:
- exact seed TxOutRef and consumed-once evidence;
- exact Factory script/policy identity and token name;
- exact initial Factory datum/config commitment;
- exact Registry script credential/address pinned in that initial state;
- exact application namespace and initial versioned profile-selection policy (including the allowed profile set for the initial rollout); the B1 publisher identity is included when B1 is allowed;
- reproducible deployment manifest and independent review evidence.

After bootstrap the seed provides no ongoing authority. The deployment-release signature and the authority for the initial application configuration are separate questions; the release must not be treated as GOV-18 adoption by itself. See §10.47. A counterfeit Factory under a different policy ID must be rejected by all consumers. An initial B1-only allowed-profile set is a bounded deployment choice; it must not hard-code the logical namespace or all future Factory instances permanently to B1.

**D1 disposition:** Factory STT + per-round identity in `Value` is the preferred uniqueness/replay design candidate. The opening authority and target correctness remain blocked by G1/G2; D1 is not closed.

## 4. G1 dependency — Canonical application governance/configuration

### 4.1 Required ledger-visible state

The Factory needs a Cardano-verifiable, versioned application configuration that records at minimum:
- Factory/game deployment namespace;
- adopted PRE-RICH application ruleset and config commitment;
- deterministic round progression and skip policy;
- exact target-derivation contract/version;
- versioned per-new-round trust-profile policy: preferred profile, minimum permitted profile, allowed profiles, fallback order and policy/config version;
- B1 publisher identity and B1-specific rules when B1 is among the allowed profiles;
- the selected profile and policy version bound immutably to each opened round;
- predecessor/configuration version and canonical governance provenance.

The Factory must read the current authenticated config state. A caller cannot select a different config, skip a lifecycle gate, or supply an arbitrary target.

### 4.2 Current blocker

The existing Haskell Governance engine is a chain-neutral deterministic model. It does not itself authenticate Cardano transaction credentials, prove the completeness of a historical PRE voting snapshot, or provide a canonical governance/configuration UTxO consumed by a Plutus/Aiken Factory. A replay result, event JSON, non-empty evidence reference, or off-chain signature cannot be promoted into ledger authority.

The missing G1 proof obligations are:

| G1 gate | Required proof | Current disposition |
|---|---|---|
| G1-A snapshot point | Deterministic voting-start instant → one exact Cardano point and finality rule | BLOCKED |
| G1-B PRE census | Complete distribution of the exact PRE asset at that point, canonical entity mapping, no omissions/duplicates, reconciled total/root | PROTOTYPE / identity and completeness unresolved |
| G1-C proof source | Authenticated certificate/proof and a Cardano-side verifier for the exact public inputs, with production trust assumptions explicit | NOT DEMONSTRATED |
| G1-D voter/delegation identity | Snapshot entities bound to actual Cardano credentials; one effective vote and no direct/delegated double count | NOT IMPLEMENTED ON CARDANO |
| G1-E lifecycle/config | Full frozen GOV lifecycle verified on-ledger; only finalized, adopted, conforming, canonical configuration advances | NOT IMPLEMENTED ON CARDANO |

The exact historical snapshot completeness/identity mechanism is not selected. A publisher, signer committee, maintainer or off-chain indexer must not become the missing authority. If the required proof cannot be established within the intended ledger limits, OpenRound must fail closed. A one-time deployment-release commitment does not, by itself, close any of these G1 proof obligations or turn its initial configuration payload into a GOV-18-adopted policy; the permitted bootstrap distinction and stop rule are explicit in §10.47.

The governance specification's normative values remain unchanged. No lock-based voting, new committee, signer threshold, or revised quorum is implied by this document.

### 4.3 Control Carrier exclusion

The existing `PRE-RICH/onchain/PreRichControlCarrier.hs` requires `authoritySigned configuredAuthority` for transitions. Its singleton/value/nonce mechanics may be useful as an engineering reference, but it is not an acceptable runtime trust root for permissionless OpenRound. Reusing its signature gate would reintroduce the privileged signer that the protocol-owner direction rejected.

**G1 disposition:** BLOCKED. No implementation shortcut or interim per-round signer is acceptable.

## 5. G2 dependency — Deterministic and authenticated BeaconTarget

### 5.1 B1 target contract

Before a Registry is opened, the adopted application configuration and the source-selection rule applicable to this Factory profile must determine exactly one `BeaconTarget`:

`(networkId, round, mainchainRef, version)`

The B1 contract still has to define:
- Materios/source network identity relevant to the selected observation profile;
- what `mainchainRef` denotes (for example, a block hash, anchor identifier, checkpoint/manifest commitment, or another explicitly selected object);
- the deterministic rule mapping a PRE-RICH round to exactly one source reference;
- the configuration/version under which that mapping is evaluated;
- the source validity, freshness, timeout and conflict behavior relied on by B1;
- the exact Cardano network and Beacon version.

The publisher, relayer, API, SDK default, keeper, and OpenRound submitter must not choose or rewrite these fields. The configured B1 publisher may publish its observation only after the target is fixed; its publication signature does not authorize or select the target.

**Scope boundary:** this B1 target-determination requirement is not the same claim as publisher-independent Materios canonicality. The B1 profile must be explicit about the source reference it accepts and the trust it places in its configured publisher. It must not be described as B3/B4 canonicality.

### 5.2 B2 attestation and target contract

B2 must be a complete assurance path of its own and must operate without invoking B3. Before opening a B2 round, the adopted application configuration must determine the exact B2 target/subject and the B2 contract must define, at minimum:

- the canonical target identity and network/version/round binding;
- the attestation statement schema/version and the exact data/observation it covers;
- the authorized attester identity or verification mechanism and the evidence-validation path;
- freshness, expiry, replay and conflict semantics;
- how the attestation is bound to the shared namespace, round cursor, selected profile and policy/config version;
- how consumers reject a B2 Registry/evidence package presented as B1 or B3, or for another namespace/round.

The B2 attestation must be independently verified against its own contract. It must not be inferred from a B1 publisher signature or a B3 Materios proof, and a B2 attester must not choose the round definition or acquire economic authority. The exact B2 proof source, verifier and target mapping remain open; no credentials, schema or cryptography are selected here.

### 5.3 External canonicality proof — B3/B4 scope, not a universal B1/B2 prerequisite

Do not make the following GRANDPA/authority-history proof chain an automatic requirement for a B1 or B2 round. It applies when a B3/B4 publisher-independent canonicality profile is selected, or when a particular B1/B2 target-selection design explicitly relies on those Materios consensus claims.

For that stronger claim, Cardano must independently establish, directly or through a separately qualified succinct proof:
- the selected Materios header, block hash and StateRoot;
- the GRANDPA justification and authority set/set ID valid for that justification;
- authenticated authority-set/consensus history from the accepted trust anchor;
- the correct runtime/storage decoding version;
- the exact storage key and `AnchorRecord` under the proven StateRoot;
- the canonical relation among round, target, anchor key, root, manifest and content;
- freshness, replay prevention and absence of conflicting canonical roots for one target.

Existing source evidence notes that Materios `submit_anchor` accepts caller-supplied `anchor_id`, `content_hash`, `root_hash` and `manifest_hash`; the observed Orynq SDK convention `SHA256(rootHash || manifestHash)` is not enforced by that runtime. This is relevant whenever the design relies on that storage record as canonical evidence; a valid-looking record alone does not establish that it is the record assigned to a PRE-RICH round.

Where a selected target rule uses a deterministic Materios storage key, it must also address first-submitter/round-key squatting. A deterministic key alone does not prevent an attacker from reserving it with an invalid record if the source runtime permits arbitrary values at that key.

**G2 disposition:** B1 and B2 each require a deterministic, independently specified target/subject and evidence contract; both remain **BLOCKED** until their source mapping, identity, freshness and conflict rules are fixed and evidenced. B3/B4 publisher-independent finality/storage canonicality remains a separate **BLOCKED** proof profile; it is not silently folded into B1 or B2.

## 6. D2 — Canonical Registry read contract

Every on-chain consumer that reads a Registry as a reference input must enforce the same canonical rule. A reference input does not execute the Registry spending validator.

For a v1 Factory-backed Registry, the consumer must require:
1. exactly one reference input at the exact configured Registry address/credential (not merely any output with a matching datum);
2. exactly one expected per-round identity asset under the authenticated Factory policy, quantity exactly one, with no duplicate matching Registry reference;
3. a decodable inline or witnessed hashed datum, failing closed when missing or malformed;
4. `brRound == brTarget.round == ticket.target.round`;
5. field-by-field equality of the complete `BeaconTarget`;
6. the expected lifecycle state (`BeaconReady` for SyncBeacon);
7. the complete publisher/identity binding established at OpenRound;
8. no selection by first-match or reference-input order.

Exact Address validation should include the configured Registry payment credential and any configured staking credential; payment-script-hash-only matching is not the complete address check.

Off-chain selectors may pre-filter for user experience but are not authority. If they observe multiple candidates, they must report an ambiguity rather than choose one.

### Current source gaps

- Aiken `sync_beacon_transaction.ak` filters Registry references by payment script hash and requires exactly one matching reference; it decodes inline/hashed datum fail-closed. It does not inspect a Factory identity asset or authenticate Registry provenance.
- Aiken `reveal.ak` is parameterized by Registry script hash and Oracle identity/publisher inputs; the package currently has no Aiken Registry Factory, Registry spending validator, or replacement minting policy.
- `src/mint.ts` selects a Pending Registry candidate by round/status before adding that UTxO as a reference input. It has an optional client-side `RELAYER_PKH` consistency check, but neither selection nor that check authenticates provenance on-chain.
- `plutus/MintPolicy.hs::readRegistry` is an **active ticket-minting consumer in the current Haskell V2 path**: it scans reference inputs and returns the datum from the first input matching the configured Registry payment script hash. It does not require exactly one matching reference or a Factory identity asset. `newPrizeDatumValid` then checks Pending status and the complete target/round relation against the new PrizeDatum, but inherits the first-match and missing-provenance weaknesses.
- This MintPolicy path is still loaded by `src/loadValidator.ts` from `mintPolicyFactoryJson` and constructed/used by `src/mint.ts`. Issue #48 qualifies the Aiken V3 PrizeValidator candidate; it does **not** by itself migrate or replace this MintPolicy.
- `src/gameFlow.ts` also selects a Registry by numeric round/status before SyncBeacon; the Aiken spending predicate is a separate on-chain boundary and must authenticate the identity independently.
- `relayer/beaconRegistrySelection.js` groups Pending entries by numeric target round and rejects duplicate numeric rounds, but has no authenticated Factory/game namespace. The active `relayer/relayer.js` uses this selector and retrieves Materios observations through a configured external endpoint.
- `plutus/PrizeValidator.hs::readRegistry` is both the Haskell V2 differential source for the Aiken PrizeValidator qualification under Issue #48 **and part of the currently loaded Haskell V2 application path**: its reader scans reference inputs and returns the first matching Registry datum by script credential. `src/loadValidator.ts` imports `prizeValidatorFactoryJson` and constructs/exports that Plutus V2 PrizeValidator factory for the DApp. It currently has no exact-one Registry reference, Factory identity-token or selected-profile/RoundBinding requirement. The generated-artifact wiring must be replaced/rebound only after the Aiken migration gates close; its presence is not approval to resume Haskell size optimization. It is also separate from the active Haskell V2 ticket MintPolicy path.

**D2 disposition:** contract specified; Aiken V3 implementation and complete consumer inventory/update are not done. Exact-head local-Yaci evidence on the separate audit commit `181c2d83e040e2daeac4f76c2ff27f5f425b0d68` still accepts the ordinary-payment fake Ready reference; see §10.46.

## 7. D3 — Authenticated Pending creation and publisher-bound publication

### 7.1 OpenRound output

The Factory's accepted OpenRound transition must atomically:
- consume exactly one valid Factory state input;
- verify the current adopted G1 configuration and G2 target proof;
- enforce the protocol-defined next-round/progression rule;
- preserve exactly one Factory STT token in exactly one continuing Factory output;
- mint exactly one new per-round identity token;
- create exactly one Pending Registry output at the exact Registry script credential/address pinned by Factory state;
- put the new identity token in that Registry output with quantity exactly one;
- set the seven existing datum fields from the authenticated target and the selected per-round profile contract; the mandatory `brRelayerPkh` field must use that profile's explicitly defined semantics in §7.3, not a Factory-lifetime B1 default;
- bind the selected profile, policy version, verifier identity, target and evidence contract to the round through the authenticated identity representation (the exact Value/script-credential topology remains a design candidate, not an ABI decision);
- reject any extra Registry output, duplicate or mismatched identity/marker, wrong target, wrong profile-specific `brRelayerPkh` value, wrong state version, or unauthorized mint.

The submitter remains permissionless. There is no separate per-round signer.

### 7.2 SkipRound transition — semantic boundary and unresolved representation

A skipped round is consumed by an explicit Factory transition, not by an implicit gap or an operator instruction. The owner directions already require contiguous progression (`lastRound + 1`) and require every skip to consume and advance the Factory state. They do not yet freeze the exact skip predicate or the on-chain representation of a skipped round.

The minimum transition contract is:

- consume exactly one valid Factory state input containing the Factory STT;
- consider only the next sequential round (`lastRound + 1`); no out-of-order skip;
- verify an objective skip-eligibility predicate derived from authenticated canonical configuration/state; no publisher, relayer, keeper, maintainer, server or operator discretion/signature can authorize the skip;
- atomically advance the Factory progression state so the skipped round is terminal and cannot later be opened;
- preserve exactly one Factory STT token in exactly one continuing Factory output;
- reject duplicate/replayed skips, arbitrary state advancement, unexpected mint/burn, and any Registry output that would make the skipped round appear as an ordinary open Pending round.

**Concurrency:** OpenRound and SkipRound compete against the same Factory predecessor. At most one can consume that predecessor. If OpenRound wins, a SkipRound built from the old state is stale; if SkipRound wins, OpenRound for that same round is no longer the next sequential transition and must fail. A later round may proceed only from the advanced canonical Factory state.

**Still open — do not invent:** the exact condition that makes a round skippable (including whether any timeout exists and which canonical clock/source governs it); the skip reason/evidence commitment; whether a skipped round needs a terminal identity token, tombstone or another durable marker; and the corresponding Factory datum/redeemer encoding. The current design does not select among those representations. A skipped round must never acquire an ordinary usable Registry identity by an implicit or later retry.

### 7.3 RegistryPublish transition

RegistryPublish must:
- consume exactly one authenticated Registry input carrying exactly one expected per-round Factory identity token;
- resolve exactly one authenticated RoundBinding/profile marker for the same namespace, round, selected profile, policy version and complete target;
- dispatch publication validation according to that authenticated profile, never according to an untrusted `brRelayerPkh` field or caller-supplied profile label;
- preserve the complete Registry `Value`, including every authenticated identity asset, from input to the sole continuing Registry output;
- preserve the exact Registry address and immutable round/target/profile/policy/publisher-semantics fields;
- enforce Pending → Ready only, no duplicate continuation, no token loss, no extra matching Registry output;
- verify the selected profile's publication predicate and evidence contract; a successful opening marker is not, by itself, proof that later publication/finality checks have passed;
- reject profile substitution, publisher-mode substitution, copied or changed round, stale/replayed/contradictory evidence, and any reduced/inflated/substituted Value.

#### Profile-scoped meaning of the existing seventh field

The seven-field `BeaconRegistryDatum` is frozen for this design exercise. Its seventh field remains `brRelayerPkh :: PubKeyHash` (mirrored as `VerificationKeyHash` in the isolated Aiken V3 type). It is mandatory data, but its authority semantics must be selected by the authenticated per-round profile binding. Do not add an eighth field, change field order/type, or overload `btVersion`.

| Selected profile | Required `brRelayerPkh` meaning | RegistryPublish authorization |
|---|---|---|
| **B1 — AUTHORIZED (intended new Factory-backed contract)** | Exact configured B1 publisher/relayer PKH copied from the authenticated adopted configuration at OpenRound. | Require that PKH's signature and the B1 beacon derivation/receipt-context checks. This is the intended authenticated B1 path; it is **not** what the current legacy V2 path establishes, because the current Pending creator can nominate the datum's signer. |
| **B2 — ATTESTED** | **OPEN:** either a configured B2 attester/publisher PKH, or a protocol-fixed no-signer sentinel if B2 publication is permissionless after its own independently verified attestation. | The B2 contract must explicitly choose and qualify one mode. Do not inherit B1's signer rule automatically, and do not treat a B2 attester signature as publisher-independent proof. |
| **B3 — VERIFIED** | Candidate: a canonical no-signer sentinel represented in the existing 28-byte field and committed in the authenticated RoundBinding. Exact sentinel bytes/derivation are **NOT SELECTED**. | The B3 branch must not require a designated publisher signature. It must validate the B3 canonicality/finality/state proof itself (or through a separately authenticated verifier receipt) before Pending → Ready. A B1 signature alone must never satisfy B3. |

A sentinel is a typed placeholder, not a signing authority. It is acceptable only if the authenticated profile binding fixes the exact sentinel value and the profile-aware Registry validator interprets it as “no signer required” for that profile. Do not assume that an arbitrary zero/empty PKH is valid or safe; the sentinel's encoding and validation are a separate review item.

**B3 publisher-independence is a validator property, not a datum label.** The active `BeaconRegistry.hs::validatePublish` unconditionally calls `relayerSigned (brRelayerPkh datum)`; therefore the current script cannot implement B3 publisher independence merely by placing a sentinel in the datum. B3 requires a profile-aware RegistryPublish path whose B3 branch verifies the authenticated binding and B3 proof without checking a publisher signature. The exact proof transport and redeemer compatibility must be reviewed; do not smuggle proof semantics into `brRelayerPkh` or `btVersion`.

For B1, publisher identity is fixed at OpenRound and cannot be changed at publication. For B2/B3, the field value and authorization mode must likewise be fixed at OpenRound and committed in the selected profile binding. A profile change after opening is always rejected.

#### Existing production-path classification and rollout

- The current Haskell V2 `BeaconRegistry` is a **datum-nominated / signer-gated legacy Registry validator**, not an authenticated B1 publisher path and not a Factory-authenticated multi-profile Registry. `src/createRound.ts` creates Pending by ordinary `payToContract` and accepts `relayerPkh` from its caller; the creator can therefore nominate the key later required by the validator. `BeaconRegistry.hs` unconditionally requires the nominated `brRelayerPkh` to sign, but this proves only that the nominated key signed, not that canonical G1 configuration authorized it. Reserve the label **B1 AUTHORIZED** for the future Factory/OpenRound path that copies the publisher from authenticated adopted configuration.
- The current Haskell V2 `MintPolicy` is an **active legacy ticket-minting consumer**, not a profile-aware Factory Registry reader. It selects the first Registry reference by payment script hash and does not check Factory identity, a profile marker, or the unique RoundBinding.
- The Haskell V2 `PrizeValidator.hs::readRegistry` is a separate **active current-runtime consumer**: it scans Registry reference inputs and returns the first matching datum by Registry script credential, without an exact-one check, Factory identity-token check or selected-profile/RoundBinding check. `src/loadValidator.ts` still loads and exposes `prizeValidatorFactoryJson` as the application PrizeValidator factory, so this is not merely a differential-only source path. It must be secured/rebound or explicitly isolated before a new Factory-backed Registry is accepted by the current DApp path.
- The isolated Aiken V3 `SyncBeacon` reader requires one reference at the configured Registry script credential and decodes the datum fail-closed, but it does not yet verify Factory identity or the selected profile marker. The isolated Aiken V3 PrizeValidator remains a migration candidate, not proof that the currently loaded Haskell V2 factory has been rebound.
- Accordingly, the existing Haskell V2 Registry/MintPolicy/PrizeValidator paths may remain only as separately bounded legacy runtime paths for their own old script identities and outstanding state. The Registry path is datum-nominated / signer-gated, not authenticated B1; the MintPolicy and PrizeValidator readers are first-match and lack Factory/profile identity. None may consume or authorize new Factory-backed B1/B2/B3 rounds. They must not be presented as the authenticated new B1 path.
- A new Factory-backed deployment requires profile-aware RegistryPublish, ticket-MintPolicy, PrizeValidator, SyncBeacon and off-chain selectors, or separately qualified replacements with an exact hash/parameter/consumer rebinding plan. Qualifying the Aiken V3 PrizeValidator alone does not replace either the active Haskell V2 ticket MintPolicy or the currently loaded Haskell V2 application PrizeValidator.

No legacy datum may be upgraded to an authenticated Factory Registry merely by adding a token or relabeling its profile. Existing tickets/Registry UTxOs remain subject to the separate D4 migration inventory and authorization gate.

A Factory reference input may bind RegistryPublish to versioned configuration, but must be authenticated and must not serialize publication by consuming the Factory state. No publication profile may give a publisher authority to select the target or open the round.

### Current source gaps

- `src/createRound.ts` currently creates Pending through an ordinary `payToContract`; the source itself records that initial creation is not constrained by an on-chain initialization validator.
- Haskell `BeaconRegistry.hs` is still the Registry spending validator loaded by the current application path: `src/loadValidator.ts` imports `beaconRegistry.plutus.json`, `src/createRound.ts` derives its address, and `src/registryFlow.ts` attaches it for Pending → Ready publication. The validator has no authenticated Factory/OpenRound initialization. It checks Pending, B1 relayer signature and beacon derivation, and finds a sole continuing datum at its own address; it does not authenticate a per-round identity token or enforce complete `Value` equality.
- `relayer/registryPublisher.js` and `relayer/relayer.js` build/submit RegistryPublish transactions. The lower-level builder currently forwards `registryUtxo.assets` into the continuation output, but this off-chain copy is not an on-chain Value-preservation predicate. `relayer/beaconProvider.js` only fetches/validates hex-shaped `mcHash` and `materiosContext` from a configured endpoint; it does not prove Materios finality or canonical target selection.
- `plutus/MintPolicy.hs` is still the Haskell V2 minting policy factory used for ticket issuance. Its `readRegistry` selects the first matching Registry reference by payment script hash; the mint predicate checks Pending status and target/round but has no Factory identity-token requirement or unique-reference guard.
- `src/registryFlow.ts` includes the seven-field datum and off-chain GameRoundCommitment checks; it expressly acknowledges that GameRoundCommitment is not authenticated by the current on-chain datum/validator.
- Therefore Factory issuance, RegistryPublish authentication/Value conservation, and mint-time Registry authentication are separate requirements. Neither the active Haskell V2 Registry/Mint scripts nor the isolated Aiken PrizeValidator prototype can be treated as a completed Factory-backed lifecycle.

**D3 disposition:** design contract specified; implementation absent. Haskell V2 `PrizeValidator` is the differential reference for Issue #48; Haskell V2 `BeaconRegistry` and `MintPolicy` remain active script boundaries that Issue #49 must explicitly secure or replace under a separately scoped qualification path.

## 8. D4 — Datum, versioning, migration, and deployment identity

### 8.1 Preferred compatibility boundary

Keep the existing seven-field `BeaconRegistryDatum` unchanged and carry the authenticated per-round identity in `Value`.

Benefits:
- no extra datum field is needed merely to identify the Registry instance;
- the Registry policy ID provides the deployment namespace;
- the asset name distinguishes the round within that namespace;
- the full `BeaconTarget` continues to be checked field-by-field;
- the existing `GameRoundCommitment` limitation remains explicit rather than being presented as authenticated state.

The policy/token encoding must be versioned and domain-separated, with shared TypeScript/Aiken golden vectors and an exact script/hash manifest. No token-name formula or script parameter set is fixed by this document.

### 8.2 Script-hash dependency/circularity

A candidate acyclic construction is:
1. build the Factory STT validator/policy without parameterizing it by the resulting Registry script hash;
2. derive the Factory policy ID from that artifact;
3. construct the Registry validator using the Factory policy ID as its identity namespace;
4. derive the Registry script hash/address;
5. bind that Registry credential in the authenticated initial Factory datum;
6. parameterize the Aiken Prize validator and all consumers with the resulting Registry hash and Factory identity.

The Factory's Registry address is stored in its authenticated state rather than included as a parameter in the Factory script hash, avoiding a direct Factory-hash ↔ Registry-hash cycle. This is a proposed topology, not yet validated by Aiken compilation, serialization or deployment tests.

All dependent script hashes and references must be rebound atomically in the implementation manifest: Prize validator, B1 Pool, MintPolicy, reference scripts, Adapter/DApp consumers, Registry address, Factory policy ID and any deployment references. No mixed old/new hashes or stale script-reference UTxOs are acceptable.

### 8.3 Legacy Registry/ticket state

A Registry UTxO without the authenticated Factory identity token must not qualify as a v1 authenticated Registry.

No trustless in-place migration has been demonstrated for old Pending/Ready entries. Ordinary payment initialization was the source of the current weakness; accepting an old datum as authenticated or retroactively adding a token without a separately proven issuance path would reintroduce it.

Before any rollout, inventory every affected network and classify:
- old Pending Registry UTxOs;
- old Ready Registry UTxOs;
- outstanding tickets referencing those entries;
- applicable old Prize script hashes and expiry/settlement paths;
- whether any old entry or ticket has already been published/consumed.

The migration policy must then explicitly specify per class whether the old path is retired, allowed only under a bounded legacy rule, terminally settled/expired, or handled by a separately authenticated migration. No option is selected here. Do not silently strand outstanding tickets, and do not silently trust old Registry outputs.

**D4 disposition:** datum-preserving identity-in-Value is preferred; token/version/script-hash binding and legacy migration remain OPEN.

## 9. Consolidated D1–D4 status matrix

| Area | Preferred design | Evidence/state | Readiness |
|---|---|---|---|
| D1 uniqueness | Factory STT + one round identity asset per Factory namespace | Prior design analysis; not implemented in Aiken | CANDIDATE |
| G1 authority | Ledger-verifiable adopted PRE-RICH config; no privileged round signer | Haskell model exists; no Cardano-verifiable governance/config UTxO or complete PRE snapshot proof | BLOCKED |
| G2 target | Profile-specific deterministic target/evidence contracts for B1, B2 and B3/B4, each independently verified | B1 mapping/source rule and B2 attestation contract not established; B3/B4 proof chain remains separate and incomplete | BLOCKED |
| D2 read | Exact Registry identity asset + exact address + unique reference + full target/status checks | Run #3147 reproduces ordinary-payment fake Ready accepted without authenticated provenance; identity authentication absent | NOT IMPLEMENTED |
| D3 create/skip/publish | Factory-authenticated OpenRound; explicit state-advancing SkipRound; publisher-bound token-preserving Publish | OpenRound/SkipRound Factory actions absent; Pending is ordinary payment; active Haskell Registry validator and MintPolicy have no Factory identity-token checks | NOT IMPLEMENTED |
| D4 migration | Seven-field datum retained; identity in Value; versioned hashes; explicit legacy policy | Migration and rollout policy unresolved | OPEN |

## 10. Acceptance and adversarial test matrix

A future implementation must test the following on the exact candidate SHA and with actual Aiken V3/ledger artifacts.

### Bootstrap and Factory
- wrong, missing, or already-consumed seed;
- wrong Factory script/policy ID, token name, quantity, or placement;
- counterfeit Factory under another policy;
- wrong initial datum/config commitment or Registry address;
- duplicate Factory thread token, missing continuation, duplicate continuation;
- unauthorized mint entry, burn, token substitution, altered Value;
- unauthorized/stale governance config or predecessor;
- concurrent OpenRound transactions against one Factory predecessor.

### Round identity and target
- same round opened twice; duplicate/replayed authorization or source evidence;
- wrong network, round, mainchain reference, version, application namespace or config version;
- B1 target mapping selects zero or more than one source reference, uses the wrong configured rule/version, or accepts an unapproved caller-selected reference;
- stale, conflicting or invalid B1 source observation under the adopted B1 validity/freshness rule;
- target selected or rewritten by caller, publisher, API, SDK, keeper or submitter;
- progression/skip/reopen that violates the adopted canonical rule.

### Per-round assurance-profile selection and autonomy
- B1 opens, publishes, verifies and completes a full round while B2/B3 evidence services and proof paths are unavailable; no B2/B3 call is made.
- B2 opens, verifies and completes a full round while B3 is unavailable; no B3 call is made.
- With a policy permitting all profiles and a floor below B3, valid B3 evidence may select B3; a submitter who does not present B3 evidence may still select B2/B1 when allowed and when the selected profile's own evidence predicate passes. This does not prove B3 was unavailable or that the selected profile was highest globally available.
- With B3 as the policy floor, omitted/absent B3 evidence causes HALT; a B2/B1 opening rejects. Repeat the same floor test for each permitted minimum.
- A caller cannot select a profile below the policy's minimum, outside the allowed set, or out of fallback order; the opened Registry and public presentation must identify the actual selected profile and policy version.
- Missing/unobtained higher-profile evidence is distinguished from malformed, stale, unauthorized, replayed, contradictory or invalid evidence. Invalid/conflicting evidence rejects and never triggers downgrade.
- No test or protocol claim treats caller-reported timeout or omitted evidence as proof that a provider is globally offline. Record only that the required package was not obtained/presented before opening. Because a permissionless submitter may simply omit a stronger package, a lower permitted profile can be selected even when that stronger package might have been obtainable elsewhere; this is the consequence of a policy that permits fallback, not proof of global unavailability.
- **The honest on-chain guarantee is policy-floor compliance:** the selected profile is in the adopted allowed set, is at or above the adopted minimum assurance floor, and its own evidence predicate passes. Do not claim that the protocol proved the selected profile was the highest globally available profile.
- If the owner requires B3 assurance for a class of rounds, the adopted policy must set the minimum floor to B3. Missing B3 evidence then means HALT; B2/B1 are not permitted fallbacks for that class. The same floor rule applies to any required minimum profile.
- The selected profile must be visible to participants and bound to the policy/config version; a B1/B2 round must never be represented as B3 assurance.
- The selected profile, policy/config version, namespace, round, target and evidence references are immutable after opening; later profile unavailability cannot downgrade or mix the active round.
- All profile-specific Factory/Registry paths are subordinated to one namespace round cursor; competing openings from the same predecessor permit at most one round identity across all profiles.
- Profile selection/fallback does not change PRE-RICH ticket admission, Economic Gate, EEV/USDM authority, liabilities, reserve, exposure, ProtectedCapital, payout rules or the 500×P limit.

### SkipRound
- skip of any round other than `lastRound + 1`;
- skip without the canonical deterministic eligibility predicate, with a forged/stale reason, or using an unapproved timeout/clock;
- implicit gap, arbitrary cursor advance, duplicate/replayed skip, or reopening a skipped round;
- OpenRound and SkipRound racing from the same Factory predecessor; the losing stale transition must not be accepted;
- privileged signer/publisher/keeper requirement for skip;
- token/tombstone/output encoding tests once the representation is separately frozen. Until then, do not claim those representation cases are implemented or qualified.

### B3/B4 canonicality (only if that profile is selected; independent of B1/B2)
- invalid/stale Materios header or StateRoot, missing/invalid GRANDPA justification, wrong authority set/set ID;
- malformed/wrong storage key, invalid proof, changed AnchorRecord, noncanonical anchor ID/value relation;
- first-submitter/round-key squatting and conflicting canonical roots.

### D2 Registry reference — all on-chain readers
- missing, counterfeit, or duplicate matching reference;
- fake Ready-shaped output without identity asset;
- wrong Factory policy ID, wrong token name, quantity zero or quantity greater than one;
- same datum at wrong address or wrong staking credential;
- malformed datum, missing hashed-datum witness, wrong full BeaconTarget, wrong round/status;
- two different Registry references in any ordering;
- off-chain selector returning ambiguity; no first-match behavior.

### Ticket mint / current Haskell V2 MintPolicy reader
- a counterfeit Pending Registry with matching numeric round and target but no Factory identity token must not permit ticket mint;
- a valid Pending Registry plus a second conflicting Registry reference must fail in both reference-input orders; first-match selection is forbidden;
- multiple Registry refs with the same round but different `mainchainRef`, network, version, or publisher must fail closed;
- wrong Registry credential, missing datum witness, duplicated/missing identity token, or wrong quantity must reject the mint;
- client-side `RELAYER_PKH` checks may improve UX but must not be required for or substitute for the on-chain decision;
- on failure, no Ticket NFT, Treasury payment, PrizePool reservation, or partial economic output may be created.

### D3 RegistryPublish — active Haskell V2 validator until replaced
- RegistryPublish must preserve the identity asset and the complete input `Value` in the sole continuing output, even though the current relayer builder already copies the input assets;
- all negative cases must reach the Registry validator/ledger predicate rather than being classified only by a client-side builder.

### D3 publisher and Value
- wrong/absent B1 publisher signature;
- altered `brRelayerPkh`, substituted publisher, changed target or round;
- RegistryPublish from non-Pending or replayed Registry;
- missing/duplicated continuing Registry output;
- identity token removed, duplicated, burned, or replaced;
- any reduction, inflation, or substitution of the complete Registry Value;
- valid independent publication for two different already-open rounds.

### D4 compatibility/migration
- old Registry datum without identity token fails the new v1 authenticated-read contract;
- cross-profile or cross-namespace Registry identity/evidence substitution is rejected by every consumer;
- one namespace cannot issue the same numeric round through two different profile paths;
- the selected profile and policy version remain immutable without changing the existing seven-field datum unless a separately approved schema decision is made;
- no silent migration of legacy Pending/Ready states;
- old outstanding ticket lifecycle/expiry behavior is explicit and reproducible;
- all TypeScript/Aiken identity encodings match exact golden vectors;
- all consumers use the same Factory namespace and round identity;
- all deployed script hashes/reference-script identities match one reviewed manifest.

No negative test may pass merely because a provider or harness rejected the transaction before Plutus execution. Evidence must distinguish construction, evaluation, ledger acceptance/rejection, and semantic assertion.

## 11. Provisional implementation impact map — NOT A WRITE AUTHORIZATION

This is an inventory for a future scoped task only. No path is authorized for code changes by this document.

### Aiken V3 primary candidate
- `poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak` — authenticate Registry reference identity and exact target.
- `poc/aiken-reveal-parity/lib/immortal/reveal_types.ak` — keep wire-compatible seven-field datum unless a separately approved schema decision requires otherwise; add explicitly versioned Factory/authorization types as appropriate.
- `poc/aiken-reveal-parity/validators/reveal.ak` — bind verified Factory/Registry identity inputs to the Prize validator.
- New Factory STT and Registry validator/mint-spend logic under the Aiken package — exact file topology to be selected after the design gates close.

### Application/Adapter callers and selectors
- `src/createRound.ts` — replace unauthenticated Pending creation only after Factory/OpenRound is qualified.
- `src/registryFlow.ts`, `src/registryDatum.ts` — publisher-bound Publish and identity-aware serialization/builders.
- `src/gameFlow.ts` — select by authenticated namespace/identity and full target, not numeric round alone.
- `relayer/beaconRegistrySelection.js` — use the same identity and reject ambiguity; remains a convenience selector, not authority.
- `src/loadValidator.ts` and generated script artifacts/configuration — rebind script topology and exact hashes only after the Factory/Registry topology is frozen.

### Active Haskell V2 compatibility/security path — NOT replaced by Issue #48
- `plutus/BeaconRegistry.hs` remains the current RegistryPublish spending validator used by `src/registryFlow.ts`; `plutus/Types.hs` remains its seven-field wire schema.
- `plutus/MintPolicy.hs::readRegistry` is a confirmed Registry reader in the active ticket-minting policy loaded by `src/loadValidator.ts` and used by `src/mint.ts`. It needs an explicit security/conformance disposition under Issue #49; Issue #48's Aiken PrizeValidator qualification does not replace it.
- `src/loadValidator.ts` still imports `prizeValidatorFactoryJson` and exposes/builds the legacy Haskell-generated Plutus V2 Prize validator. This current checked-in application wiring remains a dependency-rebinding gap under Issue #48. It does not change Aiken V3's status as the primary migration candidate or justify new Haskell optimization work.
- Until separately qualified replacements are approved and all dependent hashes/references are rebound, tests and implementation planning must account for these active/legacy Haskell V2 script boundaries. No new Haskell size optimization is implied or authorized.

### Legacy differential reference
- `plutus/PrizeValidator.hs` and its `readRegistry` path remain the Haskell V2 differential reference for the Aiken V3 PrizeValidator candidate under Issue #48.
- Any Haskell source change must be explicitly scoped: Registry/MintPolicy remediation or differential fixtures are not a license to resume Haskell PrizeValidator size optimization or silently supersede Aiken V3.

### Application, Adapter and relayer integration
- `src/createRound.ts` currently creates unauthenticated Pending by ordinary payment; it must eventually be replaced by permissionless Factory OpenRound.
- `src/registryFlow.ts` serializes/publishes the seven-field Registry datum; `src/registryDatum.ts` is the canonical TypeScript encoding helper and deliberately drops off-chain-only GameRoundCommitment.
- `src/mint.ts` selects Pending by round/status and carries an optional publisher consistency check; update for Factory identity but never treat it as authority.
- `src/gameFlow.ts` selects Ready by numeric round/status for SyncBeacon; update for identity/namespace and full target.
- `relayer/relayer.js` polls/selects Pending Registry entries and orchestrates Materios observation/publication; `relayer/beaconRegistrySelection.js` is its pure candidate selector.
- `relayer/registryPublisher.js` constructs RegistryPublish and currently forwards the input assets; on-chain equality must still be enforced.
- `relayer/beaconProvider.js` fetches external observation fields only; `src/beacon.ts` mirrors deterministic Beacon encoding/derivation but does not authenticate the external source.
- `src/loadValidator.ts`, `plutus/export/Export.hs`, `src/plutusScripts/beaconRegistry.plutus.json`, and `src/plutusScripts/mintPolicyFactory.plutus.json` bind/export/load the current script topology and must be updated/rebound only under a reviewed script-hash/ABI plan.
- `scripts/predeploy-check.mjs` verifies exported artifact presence/envelopes and must be included in artifact-manifest impact analysis.
- The consumer inventory is materially improved by this pass but remains provisional until repository-wide symbol/call-site and deployment-reference audit is completed before implementation.

### Evidence/workflow
- A dedicated adversarial fixture and JEV checks must identify fake Ready, wrong/missing/duplicate identity tokens, unauthorized Factory creation, wrong target, publisher substitution, and full-Value preservation.
- The evidence packet must bind exact source SHA, compiled Aiken script hash, Factory policy ID, Registry script hash, transaction bytes, ledger parameters, transaction IDs, UTxO transitions and artifact digests.

## 12. Remaining decisions and implementation gates

The following items remain genuinely unresolved. They must not be silently selected by an agent.

### 12.1 Owner directions already settled — not approval requests

The following are recorded directions, not open decisions to be re-approved:
- one Factory STT per game/deployment namespace, with one per-round identity token in `Value`;
- one Registry UTxO per round;
- contiguous progression by `lastRound + 1`, with explicit SkipRound consuming/advancing Factory state;
- permissionless OpenRound/SkipRound submission and deterministic on-chain validation; no privileged per-round signer or operator gate;
- one shared Factory STT/namespace sequence and per-round profile selection under canonical adopted policy; B1/B2/B3 remain autonomous profiles;
- a B1-only first deployment is a bounded rollout, not a permanent Factory-lifetime or system-wide restriction; B1 publisher is configured only for B1 rounds and cannot choose/open a target;
- preserve the seven-field `BeaconRegistryDatum` as the preferred compatibility boundary; `GameRoundCommitment` remains off-chain under the current schema.

These directions settle the architecture boundary. They do not prove G1/G2, select unrecorded SkipRound representation details, qualify bootstrap, or authorize implementation.

### 12.2 Decisions and design details still open

1. **G1 governance/config capability:** specify and independently review the Cardano-verifiable PRE snapshot, credential binding, GOV-16/17/18 lifecycle, adoption and canonical application-config state. Preserve the frozen governance rules; no privileged per-round signer or off-chain approval.
2. **Shared namespace and per-round profile selection:** specify one monotonic round cursor across B1/B2/B3; policy-bounded permissionless selection; absent-versus-invalid evidence semantics; immutable selected-profile/policy binding; cross-profile/namespace consumer rejection; and a B1-first rollout path that never forks a second sequence. Keep token-name, datum, ABI and script-topology choices open until compared.
3. **G2 B1 target selection:** define the exact meaning of `mainchainRef`, the deterministic round-to-source-reference mapping, applicable source/freshness/conflict rules and the evidence boundary that prevents the publisher or submitter choosing the target.
4. **G2 B2 attestation/target contract:** define its exact target/subject, attestation schema, attester/verifier trust boundary, freshness, replay and conflict rules, independently of B3.
5. **G2 B3/B4 canonicality (separate profile):** if/when a publisher-independent profile is selected, specify its Materios trust anchor, authority/finality/storage proof and Cardano verification path. Do not make it a B1/B2 prerequisite or claim it is already satisfied.
6. **SkipRound details:** define the objective canonical eligibility predicate, any timeout/clock source if applicable, reason/evidence commitment, terminal skipped-round representation (token/tombstone/other) and exact datum/redeemer encoding. Preserve the already-settled rule that the skip consumes and advances Factory state and cannot be operator-selected.
7. **B1 publisher lifecycle:** the publisher identity is fixed by the authenticated Factory configuration for each opened Registry. Freeze how rotation/revocation occurs through a versioned canonical configuration/deployment transition, without rewriting existing Registry identities or giving the publisher target/opening authority.
8. **Factory bootstrap:** approve the initial commitment, exact seed reference, Factory/Registry script and token manifest, initial configuration and deployment trust boundary; prove exact token placement and initial datum.
9. **Legacy state:** inventory live Registry and ticket UTxOs per network, then select an explicit expiry, segregation or separately authenticated migration policy. Do not silently trust old Registry outputs or strand outstanding tickets.
10. **D4/consumer compatibility:** retain the seven-field datum and identity-in-Value direction as the baseline, then prove script hash/ABI/resource feasibility and record all dependent consumers and artifact rebinding. Any change to datum/redeemer ABI requires separate approval.
11. **Active script-path disposition:** specify how the active Haskell V2 `BeaconRegistry` and `MintPolicy` are secured/replaced, and rebind the TypeScript loader away from the legacy Haskell-generated PrizeValidator artifact only after Issue #48 Aiken V3 qualification and dependency gates close.
12. **Implementation handoff:** after the above blockers and independent review, issue a separate serialized write authorization with exact starting SHA, agreed branch, exact path allowlist, single-writer coordination, ABI/hash/resource impact, test/evidence gates and stop conditions.

## 13. Stop conditions

Stop without writing code when:
- G1 PRE snapshot authenticity/completeness or credential binding is not proved;
- a selectable profile's target/evidence contract is not established; or a selected B3/B4 profile lacks its separately required finality/storage proof;
- a proposal introduces a privileged per-round signer, publisher-controlled target, keeper allowlist, off-chain Boolean, or manual approval;
- the Factory cannot bind the correct initial datum/address without circular script-hash dependencies;
- token mint/burn/quantity/Value invariants are ambiguous;
- any legacy-state migration would strand or silently trust existing tickets/Registry outputs;
- a required change touches paths without the separate scoped handoff;
- Aiken V3 ledger-era/cost-model/resource qualification or dependency rebinding is not complete.

**Final status: ISSUE #49 REMAINS P0 / OPEN / IMPLEMENTATION BLOCKED.** The next valid engineering step is independent design review and explicit resolution of G1/G2 and the owner decisions above—not a validator patch.


---

## 10. Follow-up evidence — Cardano Integration Lab #3138 / #3139 (2026-12-26)

**Purpose:** append exact local-Yaci evidence and its limits to this design-readiness record. This is a documentation-only update. It does not authorize or implement D1–D4, change the seven-field datum, alter any script/ABI, change Issue #48's Aiken V3 direction, or open a deployment path.

### 10.1 BeaconRegistry V2 — permissionless Pending and RegistryPublish boundaries (E3)

Cardano Integration Lab [#3138](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51888233074) ran the B0 trace against shared-branch HEAD `e2130972965515112c38f75e741d61881b2cefcb`. Step 31, `Execute B0 BeaconRegistry adversarial Yaci ledger characterization`, completed successfully. The trace source is `audit/cardano-integration/beacon-registry-adversarial-ledger-trace.ts`; it explicitly uses synthetic local-devnet data and ordinary wallet payments for the initial Registry outputs.

The retained log evidence identifies these accepted, confirmed local-Yaci transitions:

- Bootstrap transaction `00d9be9612d6a8f22759cc33002edf93d302cd48b62d74360273ddbce3ac3968` created three distinct Pending Registry outputs through ordinary payments, with no Registry minting policy, Registry spend, or authenticated deployment authority. The competing Pending output remained unspent after publication of another instance.
- `RegistryPublish` value-delta transaction `4022fc8aa40ea12db9e1fe53ba236b840a7b7b7b70b7712f0def4305fa6d6bd8` was accepted. The trace starts with 6,000,000 lovelace in the Pending Registry output and confirms a Ready continuation with 5,000,000 lovelace, while returning the removed 1,000,000 lovelace to the signing wallet. The whole transaction is balanced; the missing invariant is preservation of the Registry output Value.
- `RegistryPublish` round-mismatch transaction `886a82d998569fc6e45aec426b24c9c3ccecc9b19e78fc3078ece29bedfbf680` was accepted. Its Ready continuation preserves `brRound = target.round - 1` while the embedded `BeaconTarget.round` remains `target.round`.
- The creator-nominated relayer key was the same key used to sign publication. This proves only that the creator can nominate a key and that key can publish; it does not prove that the nominated publisher was authorized by an independent protocol authority.

These are **E3 local-Yaci ledger characterizations** of the current Haskell V2 Registry path, not Preprod/Mainnet evidence. They establish permissionless competing Pending creation, creator-selected publisher authority, acceptance of a balanced Registry Value reduction, and acceptance of a Registry/target round mismatch in the tested fixture. They do not prove payout extraction or any production deployment's current UTxO topology.

### 10.2 Aiken V3 SyncBeacon — unauthenticated Ready reference remains E3

The same run #3138 completed step 47, `Execute Aiken V3 SyncBeacon adversarial local-Yaci characterization`. The test emitted 14 cases and reported:

- Evidence ID: `d0a8727bd19686c9ee430cee6fb652100e3b4ec5dee88e805141aa47f2112c1d`.
- The `fake-ready-ordinary-payment` case was **accepted by the native local ledger**, transaction `6349bc81d7ee7b62410968d861bb2e19bb3a8362a20496f6d5b45eb9aba9871b`.
- `fakeReadyAccepted = true`.
- `multipleRegistryReferencesAccepted = false`; invalid Registry reference, duplicate structure, immutable-commitment mutation, and continuing-Value mutation were also reported false for these fixtures.
- Security finding: `UNAUTHENTICATED_READY_REFERENCE_ACCEPTED_BY_AIKEN_SYNCBEACON`; `deploymentGateClosed = true`.

This is a specific **E3 authenticity failure**: the Aiken V3 SyncBeacon path accepted a Ready-shaped reference created by ordinary payment without executing BeaconRegistry and without authenticated provenance. The duplicate-reference checks are working for the tested cases; uniqueness alone does not authenticate the sole reference. The result is limited to the exact local-Yaci fixture and does not establish a deployed Registry identity or publisher authority.

The run tested `e213097...`. The subsequent shared-branch commit `580c16eec77f9f78fcbd6ad4027cfa3c78ab437c` changed only `audit/cardano-integration/mint-policy-registry-first-match-ledger-trace.ts` and `audit/cardano-integration/revealReferenceScripts.ts`; it did not change the Aiken SyncBeacon source. Exact-head recharacterization is still tracked in run #3139.

### 10.3 Haskell V2 MintPolicy first-match — CEK finding versus ledger evidence

The compiled Haskell adversarial CEK tests in #3138 printed these source-level execution characterizations:

- two matching Pending Registry references are accepted and the first is used;
- valid-then-conflicting references are accepted because the second reference is ignored;
- conflicting-then-valid references are rejected, showing order dependence.

These are **CEK characterization results**, not native-ledger submission evidence.

The dedicated Yaci step 32, `Execute Haskell MintPolicy Registry first-match Yaci characterization`, failed before transaction submission. Ogmios/Yaci returned HTTP 400 during evaluation with `Could not unlift a value: Type mismatch: expected: bytestring; actual: data` in the Mint purpose. The run summary therefore left both `MINT_POLICY_REGISTRY_REFERENCE_AMBIGUITY_ACCEPTED` and `MINT_POLICY_REGISTRY_ORDER_DEPENDENCE_ACCEPTED` as `unknown`. No Haskell MintPolicy ledger acceptance/rejection is established by that step. Classify it as **HARNESS_OR_SETUP_FAILURE / NO LEDGER VERDICT**, not as confirmation or refutation of the first-match issue.

The run's evidence artifact was ID `17889446555`, SHA-256 `caaa11fc64ee858a681a7fe6e27a17e7ad0dfa3bf2e9a536c0bd3bb7685f18d1`. Run #3138 was later cancelled after the shared branch advanced; the completed step outputs above remain scoped to its exact tested HEAD.

### 10.4 Exact-head rerun #3139

Cardano Integration Lab [#3139](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51889465500) is testing shared-branch HEAD `580c16eec77f9f78fcbd6ad4027cfa3c78ab437c`. At the time of this documentation refresh:

- setup, fresh Plutus artifact generation, universal economic portability vectors, Claim source conformance, compiled MintPolicy Counter-lookalike CEK, Yaci Store readiness, Ogmios qualification, wallet derivation, cluster observation, Aiken Reveal build/publication, Reveal ledger twins, and the ledger smoke transaction had completed successfully;
- B0 BeaconRegistry Yaci characterization step 31 completed successfully on the new HEAD;
- Haskell MintPolicy first-match step 32 failed again; the workflow had advanced to Aiken V3 Reveal preflight at step 36;
- the full job was still in progress, its artifact was not yet present, and the failed step's new log was not yet retrievable. Its exact failure cause and ledger boundary therefore remain unclassified pending the completed run log.

Do not infer that the #3139 failure has the same root cause as #3138 until the new step log is available. Do not treat skipped downstream steps as negative ledger results.

### 10.5 Design disposition and next gates

These results strengthen the evidence for Issue #49 but do not change its authorization boundary:

1. D1 remains a **design candidate**, not an implemented or approved Factory.
2. D2 still needs every active Registry reader/consumer to authenticate the exact per-round identity, not merely select the first or sole script-address match.
3. D3 still needs an authenticated RegistryPublish transition with identity-token continuity and full Registry Value preservation.
4. G1 canonical governance/configuration authenticity and G2 deterministic target authenticity remain independent blockers.
5. D4 legacy-state and script-hash migration remain open.

The checked-in Haskell V2 `BeaconRegistry` and `MintPolicy` remain active application boundaries; Issue #48's Aiken V3 PrizeValidator migration candidate does not replace them. **Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.** The above local-Yaci results authorize no validator patch, ABI change, deployment, Preprod/Mainnet transaction, signing, or migration.



### 10.6 Aiken V3 SyncBeacon — exact source-level reason for fake-Ready acceptance

Reviewed against shared branch `work/immortal-green-closure @ 580c16eec77f9f78fcbd6ad4027cfa3c78ab437c`:

- `poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak`, blob `521c652e4f465080863bcbd78864baf9b39037d0`:
  - `registry_reference_matches()` checks only that a reference input's payment credential equals `Script(registry_hash)`.
  - `read_registry()` filters matching reference inputs, requires exactly one, and decodes its datum as `BeaconRegistryDatum`. This correctly rejects zero or multiple matches, but provides no proof that the output was created by executing BeaconRegistry or by an authorized Factory.
  - `sync_output_matches()` then checks `BeaconReady`, round equality, exact `BeaconTarget`, non-empty beacon bytes, and equality of the copied beacon/receipt fields.
  - `sync_beacon_transaction_is_valid()` checks one own Prize input, the unique matching Registry reference, one continuing Prize output, datum consistency, and exact Prize Value continuity. It has no Registry identity asset/policy check, Factory state-thread proof, authenticated creation token, or other provenance predicate.
- `poc/aiken-reveal-parity/validators/reveal.ak`, blob `273ebc541aa1b91cb5c49516da8d05aa6b7e1659`, passes the parameterized `registry_script_hash` to this function. That parameter pins *where* to read; it does not prove *how* a particular UTxO at that address was created.
- `audit/cardano-integration/aiken-sync-beacon-ledger-trace.ts`, blob `eda93eb049cda6c9a515facc110640bba22b6903`, deliberately bootstraps the `fake-ready-positive` datum through an ordinary wallet `pay.ToContract` to the genuine Registry script address. The test records `registryValidatorAttached=false`, `registryValidatorExecuted=false`, and `authenticatedProvenance=false`. The accepted case therefore isolates the exact missing predicate; it is not caused by a wrong script credential, malformed datum, duplicate references, or a bypass of the Prize validator.

**Root-cause classification:** the V3 candidate authenticates Registry *address/credential and datum shape/content*, but not Registry *instance provenance*. A Cardano script address does not itself force every output sent to that address to have been produced by running the script. An ordinary payment can create a UTxO at that address with an arbitrary datum; the spending validator is evaluated only when that UTxO is later spent. A single fake Ready UTxO can therefore pass the current SyncBeacon reader even while the duplicate-reference and datum-consistency checks work.

**Design implication:** D1 must bind each round to an authenticated per-round identity created through the authorized, permissionless Factory lifecycle; D3 must require that identity in every active Registry consumer, including Aiken V3 SyncBeacon and the still-active Haskell V2 MintPolicy/BeaconRegistry paths until they are explicitly replaced or qualified. The identity mechanism must reject both a fake Ready output with no identity asset and a counterfeit Factory/identity namespace. It does not by itself close G1 governance/configuration authenticity or G2 target authenticity/canonicality.

This is an E0 source-level explanation of the E3 local-Yaci acceptance already recorded in §10.2. It does not authorize implementation, datum/ABI changes, script parameterization, deployment, or migration. The existing D1–D4 design remains a candidate only; Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.


### 10.7 Final exact-head disposition — Integration Lab #3139 (2026-12-26)

Run [#3139](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51889465500) completed on the exact shared-branch HEAD `580c16eec77f9f78fcbd6ad4027cfa3c78ab437c`. Overall workflow conclusion: **FAILURE**, with exactly one failed step: step 32, `Execute Haskell MintPolicy Registry first-match Yaci characterization`. This section supersedes the provisional in-progress description in §10.4. The completed step outcomes remain scoped to this exact commit and ephemeral local devnet.

#### B0 BeaconRegistry — reproduced on the new exact HEAD (E3)

Step 31 completed successfully and emitted `BEACON_REGISTRY_B0_YACI_OUTCOME=success`:

- Bootstrap transaction: `557b46272069b149ce0806c5cd7397721af766b4eeb1c230dbab1f8d730031e5`.
- Accepted `RegistryPublish` value-delta transaction: `919d2a07afb1b4b1e94d08fa3406fa3497410fcbb01321fc43e1ca854777b21a`.
- Accepted `RegistryPublish` round-mismatch transaction: `01f8aa10f9d714e0935b793e5a2c9380a3263aba943a619af1e038af39e26387`.
- The competing Pending Registry UTxO remained unspent.
- Registry continuation Value changed from `6,000,000` to `5,000,000` lovelace; the removed `1,000,000` lovelace was returned to the signing wallet. This is a balanced transaction, but the Registry state itself does not preserve its full Value.
- The round-mismatch case retained `brRound = target.round - 1` while the embedded target retained `target.round`.

This is a second **E3 local-Yaci reproduction** of permissionless competing Pending creation, publisher-selected publication, Registry continuation Value reduction, and Registry/target round mismatch. It is not Preprod/Mainnet evidence and does not establish payout extraction or any deployed instance's topology.

#### Aiken V3 SyncBeacon — exact-head fake Ready accepted (E3)

Step 47 completed with `aikenSyncBeacon=CHARACTERIZATION_COMPLETED`, 14 cases and `harnessComplete=true`:

- Evidence ID: `a95f2b147d07fdb99428671b871b7118553b6e8efd152523e255875d2d29ca03`.
- The `fake-ready-ordinary-payment` transaction was accepted by local Yaci: `cf98467c5c85a9b26ac8c59bb0b318387ba3393bc6e97db3850d4cac7edfb48a`.
- `fakeReadyAccepted=true`; the other tested properties were false: multiple Registry references, invalid Registry reference, duplicate structure, immutable-commitment mutation, and continuing-Value mutation.
- Security finding: `UNAUTHENTICATED_READY_REFERENCE_ACCEPTED_BY_AIKEN_SYNCBEACON`; `deploymentGateClosed=true`.

The exact-head rerun therefore confirms that the single Ready-shaped output at the genuine Registry script address can be created through an ordinary wallet payment and accepted as a SyncBeacon reference without executing BeaconRegistry or proving authenticated Registry provenance. The duplicate-reference and datum/Value checks remain effective for the tested cases; they do not authenticate the sole reference. §10.6 records the source-level cause and the D1/D3 implication.

#### Haskell V2 MintPolicy first-match — still no ledger verdict

Step 32 failed during Ogmios evaluation, before submission. The response identified the Mint purpose and reported:

`Could not unlift a value: Type mismatch: expected: bytestring; actual: data`

The CEK expression compared a bytestring constant with a Data-wrapped byte string. This is an evaluator/parameter-ABI failure, not a transaction accepted or rejected by the Cardano ledger. The run registry consequently records:

- `MINT_POLICY_REGISTRY_YACI_OUTCOME=failure`
- `MINT_POLICY_REGISTRY_REFERENCE_AMBIGUITY_ACCEPTED=unknown`
- `MINT_POLICY_REGISTRY_ORDER_DEPENDENCE_ACCEPTED=unknown`

The failure signature is the same class as #3138, but the current exact-head log is the evidence for #3139. The shared-branch reference-script CBOR binding change did not remove the remaining parameter/Data type mismatch. The CEK source-level first-match cases remain characterization only. **Do not report Haskell V2 MintPolicy ambiguity or order dependence as ledger-reproduced.** Classify step 32 as `HARNESS_OR_SETUP_FAILURE / NO LEDGER VERDICT`.

#### Other exact-head outcomes and skipped gates

The following local tests completed successfully on this exact run:

- TypeScript serial golden vectors (step 5) and compiled Plutus serial boundary CEK tests (step 13).
- Paired Aiken V3 Prize + B1 Pool TicketRevealed, FundTreasury, TicketIssued, Pending EXPIRE, Revealed Loss EXPIRE, Revealed Win EXPIRE and TicketClaimed traces (steps 38, 41, 43–46 and 51).
- The Aiken V3 SyncBeacon adversarial characterization (step 47), with the fake-Ready finding described above.

Scope limits: the Aiken TicketIssued result is the paired candidate test using a synthetic 1:1 USDM/native-policy fixture; it does not qualify the production Haskell MintPolicy, authoritative economic admission, EEV or a Preprod Issue. The other Aiken transition passes are likewise local candidate-fixture results, not Haskell V2 parity or Preprod qualification.

Because step 32 failed, the V3 carrier and subsequent Haskell V2 EXPIRE comparison gates were skipped. Their state is **NOT TESTED / SKIPPED**, not pass and not negative ledger evidence. In particular, no exact-head Haskell V2 EXPIRE result and no V3 carrier ledger verdict is produced by #3139.

#### Final evidence packet and disposition

The workflow completed its evidence-preservation, redaction/provenance checks, JEV registry generation, packet build, upload, and Notion evidence-ledger registration steps successfully. Uploaded artifact:

- Name: `immortal-cardano-lab-evidence`
- Artifact ID: `17888704397`
- Size: `303,428` bytes
- SHA-256: `c56a9c87c965ef2601a5b81d898405b3c7569cc6c27969c47d5f281bfa2bd9d9`
- Run: [#3139 evidence artifact](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51889465500/artifacts/17888704397)

The run is therefore **partially evidentiary and overall red**, not a failed devnet bootstrap: Yaci/Ogmios setup and the later Aiken local-ledger scenarios completed, while the Haskell MintPolicy evaluator gate prevented the downstream V3/Haskell comparison path.

**Design disposition remains unchanged:** D1 is a candidate only; D2 still needs the identity proof checked by every active Registry reader/consumer; D3 still needs authenticated RegistryPublish identity continuity and full Registry Value preservation; G1 and G2 remain independent blockers; D4 migration remains open. **Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.** The run authorizes no validator patch, ABI or datum change, script parameter change, deployment, Preprod/Mainnet transaction, signing, or migration.


### 10.8 Notion JEV ledger cross-check — run #3139

The workflow's final step explicitly reported: **“Notion evidence ledger updated with run #3139.”** The target page was fetched after the run:

- Page: [IMMORTAL — Autonomous Verification Control Plane v0.1](https://app.notion.com/p/3e2c4454d6d5819cbec1c6edede714b3)
- Page ID: `3e2c4454-d6d5-819c-bec1-c6edede714b3`
- Last edited: `2026-12-26T03:35:10.511Z`
- The page contains the run-scoped JEV operational prompt with exact shared-branch SHA, run URL, artifact ID and digest, plus the observed-check registry.

The Notion registry corroborates the exact classification:

- `B0.BEACON_REGISTRY.YACI.CHARACTERIZATION`: **PASS**.
- `MINT_POLICY.REGISTRY_REFERENCE.YACI.HARNESS`: **FAIL**.
- `MINT_POLICY.REGISTRY_REFERENCE_UNIQUENESS`: **BLOCKED**.
- `MINT_POLICY.REGISTRY_REFERENCE_ORDER_DEPENDENCE`: **BLOCKED**.
- `AIKEN.SYNC_BEACON.YACI.HARNESS`: **PASS**.
- `AIKEN.SYNC_BEACON.FAKE_READY_AUTHENTICITY`: **FAIL**.
- `AIKEN.SYNC_BEACON.REGISTRY_REFERENCE_UNIQUENESS`, `INVALID_REGISTRY_REJECTION`, `INPUT_OUTPUT_UNIQUENESS`, `IMMUTABLE_IDENTITY`, and `VALUE_CONTINUITY`: **PASS**.
- The paired Aiken V3 FundTreasury, TicketClaimed and EXPIRE checks are recorded **PASS**; V3 carrier and Haskell V2 EXPIRE checks are **NOT_RUN**.

The JEV prompt states `Registry overall result: FAIL` and `20 check(s) are not PASS`. This is a run-scoped verification registry, not a protocol-wide GREEN declaration. It agrees with the GitHub run and the evidence artifact described in §10.7; it does not upgrade the blocked Haskell MintPolicy properties or authorize implementation/deployment.


### 10.9 Haskell MintPolicy applyParams ABI diagnosis — source-level root cause of step 32

**Classification:** reproducible source-level ABI mismatch causing an evaluator failure before ledger submission. It explains the #3138/#3139 MintPolicy harness failure; it is **not** a Haskell first-match ledger verdict.

#### Exact source crosswalk

- `Adapter/CARDANO/serialization/ScriptSerialization.ts`, blob `2b76be9558a88a7caaa6a670dd59aeea7a6cd2b5`: `applyScriptParams(cborHex, params: Data[])` passes Lucid Data parameters to `applyParamsToScript`.
- `src/loadValidator.ts`, blob `004c8d2281da0cb062b2e7387b597b6bd7578ae3`: `buildMintPolicy` supplies seven Lucid parameters in order: five raw hex strings for `counterHash`, `prizeHash`, `registryHash`, `treasuryHash`, `b1PrizePoolHash`; then the OracleState constructor Data; then the raw publisher key-hash string.
- `plutus/MintPolicy.hs`, blob `dd4e156346db641db24849998f84e56baf5b4d6b`: `wrap` and `compiledPolicyFactory` declare the first five parameters as typed `ScriptHash`, not `BuiltinData`. The wrapper applies `unsafeFromBuiltinData` only to OracleState, publisher, redeemer and context; the five ScriptHash parameters are passed directly into `mkPolicy`.
- The evaluator's #3139 failure is exactly `equalsByteString` receiving `con bytestring #5872caf2750c89966162e356a21e191c14b209abfdeb6e13e953c61f` on one side and `con data (B #5872caf2750c89966162e356a21e191c14b209abfdeb6e13e953c61f)` on the other. The same bytes are present, but the UPLC values have different types. Ogmios reports `expected: bytestring; actual: data`, Mint purpose, HTTP 400, before the trace reaches submission.

This is consistent with the factory ABI: Lucid supplies Plutus Data constants, while the Haskell factory declares raw ScriptHash arguments. The trace's first policy path after the burn check is `findCounterInputs counterHash`; therefore `counterHash` is the first parameter to inspect, but the retained evaluator error does not label the argument position. **Do not claim that the hash `5872...` is conclusively mapped to `counterHash` without a parameter-by-parameter evaluator probe.**

#### Internal control comparisons

- `plutus/B1PrizePool.hs`, blob `175be60b8f01ef214c92d7527191bcebb66ad656`: its factory wrapper accepts every applied parameter as `BuiltinData`, then explicitly decodes the Prize hash, Oracle identity, publisher, Pool token policy/name, datum, redeemer and context. This is compatible with the same `Data[]` builder contract.
- `plutus/CounterValidator.hs`, blob `29d3bcf6d6a4a0b4348cfa5e17a61ec822093870`, and `plutus/BeaconRegistry.hs`, blob `184f4178139dde01845853dcc0ab51371949ec9b`, likewise receive their applied values as `BuiltinData` and decode them at the wrapper boundary.
- The already-ratified bootstrap donor PR #61 contains the same ABI discipline in `PRE-RICH/onchain/V3EconomicStateCarrierMintPolicy.hs`, blob `1aab9d531308cce65f6f71a4a0300387c69d2308`: its comment explicitly says Lucid supplies Plutus Data constants, changes `TxOutRef` and `TokenName` wrapper parameters to `BuiltinData`, and decodes each with `unsafeFromBuiltinData`. PR #61 does **not** change `plutus/MintPolicy.hs` or `plutus/PrizeValidator.hs`; this issue is not repaired by its bootstrap port.
- A related, unqualified factory-boundary risk exists in `plutus/PrizeValidator.hs`, blob `45f4158c84587db5a3cd3851f35f0d1472d35700`: `wrap` declares argument 1 `regHash :: ScriptHash`, argument 2 `table :: PrizeTable`, and argument 4 `oraclePublisher :: PubKeyHash` as typed Haskell values, while `src/loadValidator.ts` sends all four supplied parameters through Lucid `Data[]` (Registry hash, `prizeTableToData(table)`, OracleState `Constr`, publisher hash). `PrizeTable` has an `IsData` encoding in `plutus/GameRules.hs` (blob `b4f4ee344c8ce46020b975c62179c118a40c96fc`), but that fact alone does not establish that a `Data` constant is compatible with the compiled factory's typed `PrizeTable` ingress. Parameters 1, 2 and 4 therefore remain unqualified static risks requiring independent probes; #3139 does not establish a PrizeValidator evaluator or ledger failure.

#### Correct interpretation and next bounded action

1. Reclassify the repeated #3138/#3139 MintPolicy blocker from a generic provider/setup unknown to **SCRIPT_PARAMETER_ABI_MISMATCH / PRE-SUBMISSION EVALUATOR FAILURE**. #3139 itself submitted no transaction, so it provides no first-match/order ledger verdict. A later exact-head CEK suite in #3141 provides E2 characterization of first-match acceptance and order dependence (see §10.13), but native-ledger/Yaci acceptance or rejection of those twins remains `unknown` because step 32 was skipped.
2. The likely wrapper-only repair pattern is to make each Lucid-applied parameter enter the factory as `BuiltinData`, then decode it exactly once to the intended Haskell type before calling `mkPolicy`. Apply the same audit principle to PrizeValidator's typed hash/key parameters.
3. Before any such source change, prepare a parameter-indexed ABI fixture that proves all seven supplied values' Data shapes against the compiled factory signature, then run one valid synthetic Issue through Yaci and record evaluation, submission and confirmation separately. Only after that succeeds should the three first-match/ordering Registry twins be evaluated.
4. Any wrapper change alters the compiled script and parameterized script hash. It is an ABI/script-hash change, not a harness-only patch: update the changed-path manifest, build/hash evidence, dependent addresses/reference scripts and migration analysis before any deployment consideration.

**Authorization boundary:** this diagnosis is documentation-only. Issue #49 explicitly says that the D1–D4 design direction does not yet authorize validator changes, ABI changes, MintPolicy changes, deployment configuration or on-chain state. Do not edit `MintPolicy.hs`, `PrizeValidator.hs`, the shared `work/immortal-green-closure` line, or any deployed script on the basis of this diagnosis alone. **Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.**

### 10.10 Loader/factory parameter ABI matrix — cross-check of the loaded Haskell V2 scripts

**Classification:** source-level ABI inventory. The MintPolicy mismatch is corroborated by the #3139 Ogmios evaluator response. The PrizeValidator findings below are static compatibility risks only; #3139 did not execute or fail PrizeValidator.

#### Serialization contract

- `Adapter/CARDANO/serialization/ScriptSerialization.ts` (blob `2b76be9558a88a7caaa6a670dd59aeea7a6cd2b5`, lines 26–35) declares `applyScriptParams(cborHex, params: Data[])` and passes those parameters to Lucid `applyParamsToScript`.
- `src/loadValidator.ts` (blob `004c8d2281da0cb062b2e7387b597b6bd7578ae3`) supplies raw hexadecimal strings for hash/key values and explicit `Constr` values for structured Plutus data. A raw string is therefore still a Plutus Data byte-string constant at the apply-parameter boundary; it is not automatically unwrapped into a Haskell `ScriptHash` or `PubKeyHash` newtype.

#### Cross-script matrix

| Script factory | Applied argument(s) from TypeScript | Haskell factory ingress | Static disposition |
|---|---|---|---|
| Haskell V2 MintPolicy | 1–5: raw hex strings for Counter, Prize, Registry, Treasury and B1PrizePool hashes; 6: OracleState `Constr`; 7: publisher hash string | `ScriptHash × 5`, then `BuiltinData × 4` (OracleState, publisher, redeemer, context) | **Confirmed mismatch class.** Arguments 1–5 are declared as typed `ScriptHash` at the wrapper boundary but arrive through `Data[]`. The #3139 evaluator proves a bytestring-versus-Data mismatch in this factory; it does not identify the argument index. The latest shared branch now contains an isolated CEK probe for all five positions, but the latest matching CI run had not yet reached that test at the time of this document update. |
| Haskell V2 PrizeValidator | 1: raw Registry hash; 2: `prizeTableToData(table)`; 3: OracleState `Constr`; 4: raw publisher hash | `ScriptHash`, `PrizeTable`, `BuiltinData`, `PubKeyHash`, then `BuiltinData × 3` (datum, redeemer, context) | **Three unqualified risks:** arguments 1 (`ScriptHash`), 2 (`PrizeTable`) and 4 (`PubKeyHash`) are typed at the Haskell factory boundary while the loader supplies them through `Data[]`. `GameRules.hs` derives `IsData`/`makeLift` for `PrizeTable` and TypeScript encodes constructor 0 with five integer fields, but schema-level encoding similarity does not prove UPLC factory-argument compatibility. Argument 3 enters as `BuiltinData` and is decoded in the wrapper. No PrizeValidator evaluator or ledger failure is established by #3139. |
| Haskell V2 B1PrizePool | 1: Prize hash; 2: OracleState `Constr`; 3: publisher; 4–5: pool token policy/name | `BuiltinData × 8` (five applied constants, datum, redeemer, context) | **Ingress shape aligned:** all factory parameters enter as `BuiltinData`; the wrapper decodes the Prize hash, publisher and pool-token policy/name, while OracleState remains `BuiltinData` into `mkValidator` and is decoded there when used. This is the comparison pattern for Data[]-based parameterization. |
| Haskell V2 CounterValidator | No applied factory constants in the current loader; datum, redeemer and context are runtime arguments | `BuiltinData × 3` | Runtime wrapper boundary aligned; not a parameterized-factory comparison. |
| Haskell V2 BeaconRegistry | No applied factory constants in the current loader; datum, redeemer and context are runtime arguments | `BuiltinData × 3` | Runtime wrapper boundary aligned; not a parameterized-factory comparison. |

#### Evidence boundaries and consequences

1. The #3139 error establishes that the active MintPolicy factory reaches an unwrapping/type mismatch before transaction submission. It does **not** establish which of its five hash parameters is first to fail, nor whether first-match or reference-order ambiguity would be accepted by the ledger.
2. The PrizeValidator wrapper presents the same *shape of risk* for Registry hash, PrizeTable and publisher-key ingress. This is an E0 source-level finding only. It must not be reported as a reproduced evaluator failure, a ledger rejection, or a cause of any skipped PrizeValidator gate.
3. No positive ABI conclusion is assigned to `PrizeTable`: `unstableMakeIsData` establishes its ledger Data encoding, and the TypeScript helper constructs constructor 0 with five integer fields, but the factory still declares a typed `PrizeTable` argument rather than a `BuiltinData` ingress/decode. A compiled-factory probe must establish whether that applied Data term is compatible.
4. The B1PrizePool wrapper is a positive source-pattern comparator because its applied arguments are all accepted as `BuiltinData` and decoded at the wrapper boundary. This does not independently qualify its application economics or ledger behavior.
5. Any change to either Haskell wrapper changes the compiled script and parameterized script hash. It therefore changes dependent policy IDs, addresses/reference scripts and the deployment manifest; it cannot be treated as a harness-only adjustment.

#### Next bounded diagnostic — subject to explicit implementation authorization

- The parameter-indexed MintPolicy CEK probe is now present in `plutus/test/MintPolicyB1ValuePreservationTest.hs`, latest shared blob `6d20bad2331c6549185d7584251cc1664deabec8` on HEAD `2034ce1ba9d98729aa70e53f23114c9dd603e5c7`. It isolates Data-wrapped bytestring application at each of the five hash positions using raw UPLC application; it retains a typed positive control. Its CI execution was still pending: Haskell Semantic Conformance #478 had not reached step 6, and Cardano Integration Lab #3141 had not reached step 12. Earlier Cardano Lab #3140 was cancelled before step 12; Haskell #477, on the older `b848...` SHA, remained in progress without a test outcome at the last poll.
- Read the exact CEK output before mapping the #3139 `5872...` bytes to an index. The probe currently uses `assertEvaluatesWithError`; this establishes rejection only, so correlate each position with the typed positive control and the specific evaluator trace rather than inventing a failure reason.
- Separately probe PrizeValidator arguments 1, 2 and 4; use OracleState argument 3 as the existing `BuiltinData` positive control. Treat the PrizeTable vector as unqualified until the compiled factory accepts the exact Lucid-shaped `Constr` term.
- Only after a factory can be parameterized and a valid synthetic Issue evaluates should the MintPolicy Registry first-match twins be submitted to Yaci. Record build, evaluation, submission and ledger outcome separately.
- Do not modify `MintPolicy.hs`, `PrizeValidator.hs`, generated scripts, hashes, workflow configuration, or the shared branch without the separate protocol-owner authorization required by Issue #49.

**Current disposition:** MintPolicy ABI mismatch class is source-and-evaluator corroborated; the five individual hash positions have a diagnostic CEK probe on shared HEAD `2034ce1ba9d98729aa70e53f23114c9dd603e5c7`, but its CI execution result remains pending. PrizeValidator arguments 1/2/4 remain unqualified E0 static risks; no script source or on-chain behavior has been changed by this section. Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.

### 10.11 Notion continuity cross-check — Agent C C4 initial Registry authority trace

The Notion page **IMMORTAL / PRE-RICH — End-to-End System Map & Continuity Checkpoint** was fetched at `2026-12-26T05:17:00.811Z`. Its section **“Agent C — C4 initial BeaconRegistry authority trace (2026-12-26)”** records an E0 source-level audit on Agent C's separate branch HEAD `ee4e1525a1971056d55ff09c855e817d0f302ab8`.

That independent read-only report records the same security boundary now described in this document:

- `src/createRound.ts` creates the initial Pending output by ordinary payment and lets the caller supply `relayerPkh`; the initial creation does not execute the Registry validator or require an authenticated identity mint.
- `plutus/BeaconRegistry.hs` validates the later `RegistryPublish` transition of an existing input. It requires the pkh embedded in that datum to sign; it does not authenticate who was entitled to create the initial Pending output.
- `src/mint.ts` has only an optional client-side `RELAYER_PKH` consistency check. If unset, it warns and continues; this is not an on-chain guarantee.
- `plutus/MintPolicy.hs::readRegistry` scans reference inputs at the Registry script hash and returns the first decodable match; this does not authenticate the Registry instance or enforce a unique identity token.

**Snapshot limitation:** the Notion C4 report cites Agent C-branch blobs `src/mint.ts = cefc41c9d8b1cc7453403fbd321b42a834964e52`, `plutus/MintPolicy.hs = 0d59fc05b4c11873984fffd10014bd46d8470509`, and `plutus/Types.hs = a10b2ce9b74b2e91dc7d75577996dc9abb555930`. They are not the current Agent B shared-branch blobs. The current `work/immortal-green-closure` sources were re-fetched independently for this audit: `src/mint.ts = ab243be32be7a416f9b92b81d4d7a634d6b3c58a`, `plutus/MintPolicy.hs = dd4e156346db641db24849998f84e56baf5b4d6b`, and `plutus/Types.hs = 60caeb747018b512e8e6ae7d8a100bb7023863d9`. `plutus/BeaconRegistry.hs` remains blob `184f4178139dde01845853dcc0ab51371949ec9b` in both source snapshots.

The Notion C4 finding is therefore **corroborating E0 evidence for the design-level trust gap**, not a substitute for the current-branch source audit, not a live UTxO inspection, and not a ledger verdict. The Agent C lane remains `work/b3-materios-provenance-evidence`; this cross-check creates no work request or write on that lane and does not make Materios B3 a dependency of Issue #49.

The current Agent B source conclusions and exact current blob identities remain those recorded in §§10.7–10.10. Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.

### 10.12 MintPolicy indexed ABI probe — current shared-branch and CI state

The protocol owner added a diagnostic CEK test on the existing shared branch; this is a test-only source change, not a validator/ABI repair:

- Commit [`b84844736f367729c5c47867baa3e85f806e4cff`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/b84844736f367729c5c47867baa3e85f806e4cff) first introduced the five-index probe in `plutus/test/MintPolicyB1ValuePreservationTest.hs`.
- Follow-up commits `eaf573a34f32cacf5af690e2d0d249911ae42742` and [`2034ce1ba9d98729aa70e53f23114c9dd603e5c7`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/2034ce1ba9d98729aa70e53f23114c9dd603e5c7) replaced the typed-code coercion path with raw UPLC `applyProgram` and added the explicit result type. Current test blob: `6d20bad2331c6549185d7584251cc1664deabec8`.
- The test keeps a typed factory application as a positive CEK control, then injects a Lucid-shaped `Data(B bytes)` term at exactly one of the five typed `ScriptHash` positions (Counter, Prize, Registry, Treasury, B1PrizePool), with the other hash arguments retained as typed constants. Each injected case is expected to fail evaluation. This is diagnostic CEK evidence, not a Yaci submission and not a validator fix.
- Cardano Integration Lab #3140 (run ID `51902277358`, tested HEAD `b848447...`) was **cancelled before step 12**; the indexed probe was skipped, so #3140 yields no CEK result.
- Haskell Semantic Conformance #477 (run ID `51902277356`, HEAD `b848447...`) was still in progress at its MintPolicy test step at last poll; no final step result or log was available.
- On refined HEAD `2034ce1ba9d98729aa70e53f23114c9dd603e5c7`, Cardano Integration Lab #3141 (run ID `51902575402`) reached step 12 but failed while compiling the test, before CEK execution. GHC reported `GHC-87491` for postpositive `qualified` imports at `test/MintPolicyB1ValuePreservationTest.hs:18:27` (`PlutusCore.Default`) and `:21:26` (`UntypedPlutusCore`), suggesting `ImportQualifiedPost`. The indexed probe did not run; step 32 Haskell MintPolicy first-match Yaci characterization was skipped. Classify step 12 as `HARNESS_COMPILE_FAILURE / NO CEK RESULT`, not as an ABI test result or a ledger verdict.
- Minimal test-harness correction indicated by GHC: use `import qualified PlutusCore.Default as PLC` and `import qualified UntypedPlutusCore as UPLC`, or explicitly enable `{-# LANGUAGE ImportQualifiedPost #-}`. This does not change the test's UPLC logic and is not an ABI/validator correction.
- The #3141 evidence artifact is ID `17894617028`, size 14,873 bytes, SHA-256 `caf5068529f2235c07906c54484fb161365ec76c182c1aebf0dc93478388ca10`. The workflow completed with overall FAILURE and registered run #3141 in the Notion JEV ledger.
- Haskell Semantic Conformance #478 (run ID `51902575400`) on the same HEAD had entered step 6, `Compiled MintPolicy B1 Value-preservation conformance`, but remained in progress at last poll; its log asset was not yet available. Haskell #477 on the prior `b848...` SHA likewise had no final result at last poll.

**Evidence classification:** the source/evaluator diagnosis from #3139 remains established. The five-index CEK result is **NOT YET OBSERVED** on the latest HEAD. Do not mark the probe PASS, infer which index produced #3139's bytestring/Data error, or use these CEK cases as a ledger verdict. Even after the probe succeeds, the MintPolicy wrapper remains incompatible with the application Data[] path until a separately authorized ABI correction is made, and Issue #49's Registry authenticity/provenance findings remain independent blockers.

### 10.13 MintPolicy Registry first-match behavior — exact-head CEK characterization in #3141

The indexed ABI probe in step 12 did not compile, but the earlier `Compile Claim validator source conformance` step in the same #3141 job ran `cabal test beacon-registry-adversarial-tests` successfully. The exact current source is `plutus/test/BeaconRegistryAdversarialTest.hs`, blob `7821bfc2e4cb04f2456b1793b6a6250d8ae4c68a`, on HEAD `2034ce1ba9d98729aa70e53f23114c9dd603e5c7`.

The source-level mechanism is explicit in `plutus/MintPolicy.hs`, blob `dd4e156346db641db24849998f84e56baf5b4d6b`, `readRegistry` lines 246–265: it walks `txInfoReferenceInputs` from the head, and on the first input matching the configured Registry payment ScriptHash it decodes that datum and returns immediately; it does not continue to count matching references. The test file builds `txInfoReferenceInputs` with `zipWith` over the supplied Registry list, preserving the input order. It calls the actual compiled `MintPolicy.compiledPolicyFactory` through a synthetic `ScriptContext` and emitted these observations:

- A positive-price MintPolicy CEK accepts a buyer-controlled Pending Registry reference without spending Registry or requiring relayer authorization; the Oracle quote in this fixture is synthetic.
- Two matching Pending Registry references are accepted and the first is used.
- A valid Registry reference followed by a conflicting second reference is accepted because the second is ignored.
- The same conflicting Registry first, followed by a valid one, is rejected. This confirms that the CEK result depends on reference-input order for the tested fixture.
- The suite also characterizes RegistryPublish accepting a continuing-output Value delta under a deliberately unbalanced CEK context; this is explicitly a CEK characterization, not balanced transaction or ledger evidence.

The workflow log reports the `beacon-registry-adversarial-tests` suite as **PASS**; its `CHARACTERIZATION` lines are the observed security gaps, not assertions that those behaviors are desirable. This is **E2 compiled-Plutus CEK evidence** on the exact #3141 HEAD.

**Boundary:** this does not promote the first-match/order findings to E3 native-ledger evidence. Cardano Integration Lab #3141 step 32, `Execute Haskell MintPolicy Registry first-match Yaci characterization`, was skipped after the earlier step 12 test-compilation failure. The Yaci acceptance/rejection result therefore remains **NOT RUN / UNKNOWN**. The CEK test also applies the five hash constants through the typed Haskell application path, so it does not resolve or bypass the separate Lucid Data[] ABI failure established by #3139.

**Disposition:** the current Haskell MintPolicy has an executed CEK characterization of first-match acceptance and reference-order dependence; it still has no #3141 Yaci ledger verdict. A valid ABI factory application and a separately executed Yaci twin set remain required. Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.


### 10.14 MintPolicy indexed ABI probe — harness syntax retries and exact current HEAD (2026-12-26)

This section supersedes the pending-status wording in §10.12 for the later run attempts. It records only the test harness and CI evidence; it does not repair or change the production factory/loader ABI.

#### Runs on the intermediate test-only commit `624460b`

The owner added `{-# LANGUAGE ImportQualifiedPost #-}` in commit [`624460b65cd5490c50ca4811fb7834f574589d17`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/624460b65cd5490c50ca4811fb7834f574589d17). This addressed the two GHC-87491 postpositive-import errors observed on HEAD `2034ce1`. The next exact-head runs exposed a second test-source syntax issue:

- Cardano Integration Lab [#3142](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51904050898), run ID `51904050898`, tested `624460b`. Step 12, `Execute compiled MintPolicy Counter lookalike CEK characterization`, failed while compiling `plutus/test/MintPolicyB1ValuePreservationTest.hs`. GHC reported `GHC-58481`, `parse error on input ‘->’`, at line 383, where the lambda contained two literal backslashes before `parameterIndex` (`\\parameterIndex ->`). No CEK evaluation occurred.
- Haskell Semantic Conformance [#479](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51904050951), run ID `51904050951`, tested the same `624460b` HEAD. Its MintPolicy conformance step 6 failed with the same GHC-58481 parse error at line 383. The job log confirms the failing test compile; it is not a semantic CEK result.

Classification for both runs: **HARNESS_PARSE_FAILURE / NO CEK RESULT**. In #3142, downstream step 32, `Execute Haskell MintPolicy Registry first-match Yaci characterization`, did not run. The generated JEV registry recorded `COUNTER_LOOKALIKE_CEK_OUTCOME: failure` because the enclosing workflow step failed; this generic status must not be interpreted as a CEK security finding. The #3142 evidence artifact confirms packet collection only: artifact ID `17895196676`, SHA-256 `291d2c0aa021383a975bca2fdffa14026b01d36736b6feb8576bbec5958cce2d`.

#### Corrected probe on current shared HEAD `eea01afb`

Commit [`eea01afb9f4ab38268cbfafe661c70193fd64c35`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/eea01afb9f4ab38268cbfafe661c70193fd64c35), titled `test(agent-b): assert typed mismatch for each MintPolicy parameter`, changes only `plutus/test/MintPolicyB1ValuePreservationTest.hs`. It corrects the lambda to a single Haskell backslash and adds `assertBytestringDataMismatch`, which evaluates each indexed application and checks that the rendered CEK error mentions both `bytestring` and `data`. The test still retains the typed-argument successful control and applies a Lucid-shaped `Data(B bytes)` term to one of the five typed `ScriptHash` positions at a time (Counter, Prize, Registry, Treasury, B1PrizePool).

This assertion is more specific than the earlier generic `assertEvaluatesWithError`, but it is a textual check over `show err`, not a structured equality against one exact CEK error constructor or full diagnostic. Report the individual index only when the new run emits its per-index `CONFIRMED ABI TYPE MISMATCH` line. A successful test would establish E2 compiled-CEK evidence for those five parameter positions; it would not be a Yaci transaction, a production ABI fix, or E3 ledger evidence.

Exact-head CI triggered by `eea01afb`:

- Haskell Semantic Conformance [#480](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51905879512), run ID `51905879512`, job `160479738507`: **IN PROGRESS** at step 6, `Compiled MintPolicy B1 Value-preservation conformance`, at the time of this document update.
- Cardano Integration Lab [#3143](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51905879529), run ID `51905879529`, job `160479738453`: **IN PROGRESS** at step 11, `Compile Claim validator source conformance`, at the time of this document update. The later step 12 ABI probe and step 32 Yaci twins have no result yet.

Other same-head workflows already observed green include Protocol Declaration Conformance #6087, Algorithmic Governability Adversarial Lab #7247, Cardano Adapter Sale Conformance #6969, IMMORTAL Portability Conformance #4570, and Documentation Link Check #4662. These are separate gates and do not supply a MintPolicy ABI verdict.

#### Current evidence disposition

1. The #3138/#3139 Ogmios mismatch remains the source/evaluator evidence for the Data-versus-bytestring parameter ABI mismatch before submission.
2. #3141/#478 failed at GHC import syntax on HEAD `2034ce1`; #3142/#479 failed at lambda syntax on HEAD `624460b`. Neither pair produced an indexed CEK result.
3. HEAD `eea01afb` contains the corrected, stricter diagnostic test, but #480/#3143 remain in progress. **The five individual ABI indices are still unconfirmed until their exact-head CEK output is observed.**
4. The E2 Registry first-match/order characterization recorded in §10.13 remains valid independently. No #3141/#3142 Yaci Registry twin result exists; step 32 was skipped, so E3 remains NOT RUN / UNKNOWN.
5. The production Haskell MintPolicy wrapper, TypeScript loader, compiled script artifacts, hashes and deployed state have not been changed by these test-only commits. The PrizeValidator arguments 1/2/4 remain separate E0 static risks without an observed evaluator/ledger failure.
6. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**. No generic "vai", passing test-harness build, or diagnostic CEK output authorizes a production validator/ABI/deployment change. Any such change still requires explicit protocol-owner authorization and an exact serialized path handoff.


### 10.15 MintPolicy indexed ABI probe — import failure on corrected HEAD `eea01afb` (#3143)

Cardano Integration Lab [#3143](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51905879529), run ID `51905879529`, tested the exact shared-branch HEAD `eea01afb9f4ab38268cbfafe661c70193fd64c35`. The test progressed past the prior import/pragma and lambda syntax errors, and GHC then failed at the `PlutusTx.Code` import in `plutus/test/MintPolicyB1ValuePreservationTest.hs:24:37`:

```text
In module ‘PlutusTx.Code’:
  ‘DeserializedCode’ is a data constructor of ‘CompiledCodeIn’
To import it use
  import PlutusTx.Code( CompiledCodeIn( DeserializedCode ) )
or
  import PlutusTx.Code( CompiledCodeIn(..) )
```

The test currently imports `DeserializedCode (..)` as though it were a standalone type. GHC identifies it as a constructor exported through `CompiledCodeIn`. This is a **test-harness import/export-list error**, not a CEK evaluation failure and not an ABI result. The smallest source-level correction indicated by the compiler is to import `CompiledCodeIn(DeserializedCode)` (or `CompiledCodeIn(..)`) while retaining the separately required `CompiledCode`, `getCovIdx` and `getPlc` names as needed. This is a proposed test-only correction; it has not been applied in this document.

Exact run disposition:

- Step 12, `Execute compiled MintPolicy Counter lookalike CEK characterization`: **FAIL during Haskell test compilation**, before any call to `evaluateCompiledCode`. No per-index `CONFIRMED ABI TYPE MISMATCH` output exists.
- Step 32, `Execute Haskell MintPolicy Registry first-match Yaci characterization`: **SKIPPED**. No E3 native-ledger twin result.
- Step 52, `Enforce successful Aiken build for Claim candidate`: **FAIL because the pinned Aiken check/build did not run after the earlier gate failed**. Do not interpret it as an Aiken semantic result.
- Evidence artifact ID `17895931384`, SHA-256 `8cc951f50f1dac13a7c1741ff413f1540a818332e094769df284bec51f84e4d9`, size 14,875 bytes. The artifact and automatic JEV registration confirm evidence collection only.

The automatic JEV field `COUNTER_LOOKALIKE_CEK_OUTCOME: failure` represents the failing workflow step. Its exact source log establishes **HARNESS_IMPORT_FAILURE / NO CEK RESULT**. It must not be interpreted as a MintPolicy predicate failure or a confirmation of the five-index ABI mismatch.

Haskell Semantic Conformance [#480](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51905879512), run ID `51905879512`, job `160479738507`, on the same `eea01afb` HEAD has now completed with failure at step 6, `Compiled MintPolicy B1 Value-preservation conformance`. Its own log independently reports the same `PlutusTx.Code` import/export-list error as Cardano Lab #3143: `DeserializedCode` is a constructor of `CompiledCodeIn` and must be imported through `CompiledCodeIn(DeserializedCode)` (or `CompiledCodeIn(..)`). The failure occurs while compiling `MintPolicyB1ValuePreservationTest.hs:24:37`, before `evaluateCompiledCode`; #480 therefore provides no per-index CEK result. Do not copy the #3143 outcome by inference: #480 has now been independently checked from job `160479738507` logs.

**Current disposition:** the corrected #3143 test source still has not executed. The five individual parameter indices remain unconfirmed. The independent E2 first-match/order characterization in §10.13 remains valid, while the Yaci Registry reference twin result remains NOT RUN / UNKNOWN. The next minimal diagnostic is the compiler-indicated import correction in the test only, followed by exact-head CI. No production script/ABI/loader/workflow/deployment code has been changed. Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.


### 10.16 Haskell Semantic Conformance #480 — independent confirmation of the test import failure (2026-12-26)

Haskell Semantic Conformance [#480](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51905879512), run ID `51905879512`, job `160479738507`, checked out exact shared HEAD `eea01afb9f4ab38268cbfafe661c70193fd64c35`. The run completed with overall **FAILURE**. Step 6, `Compiled MintPolicy B1 Value-preservation conformance`, failed while compiling `plutus/test/MintPolicyB1ValuePreservationTest.hs`:

```text
MintPolicyB1ValuePreservationTest.hs:24:37: error:
In module ‘PlutusTx.Code’:
  ‘DeserializedCode’ is a data constructor of ‘CompiledCodeIn’
To import it use
  import PlutusTx.Code( CompiledCodeIn( DeserializedCode ) )
or
  import PlutusTx.Code( CompiledCodeIn(..) )
```

This is independently observed in the Haskell Semantic Conformance job log (error emitted at 2026-12-26T06:22:21Z), not inferred from Cardano Lab #3143. The compiler identifies an invalid import shape: the test imports `DeserializedCode(..)` as a top-level name, although it is a constructor of `CompiledCodeIn`. The minimal compiler-indicated test-only adjustment is to import `CompiledCodeIn (DeserializedCode)` (or `CompiledCodeIn(..)`) while retaining the other required names.

**Classification: HARNESS_IMPORT_FAILURE / NO CEK RESULT.** The compile failed before the evaluator was invoked. There are no per-index `CONFIRMED ABI TYPE MISMATCH` lines and no E2 indexed ABI result. Haskell #480 and Cardano Lab #3143 now independently establish the same test-harness import defect on the same exact HEAD; they do not establish the five parameter indices, repair the production ABI, or provide an E3 result.

**Current evidence disposition:**
1. The source/evaluator mismatch observed in Cardano Lab #3138/#3139 remains the production Data-versus-bytestring ABI evidence.
2. The E2 Registry first-match/order characterization in §10.13 remains valid independently.
3. The indexed five-parameter CEK probe remains **NOT EXECUTED** because the test harness does not compile.
4. Cardano Lab #3143 step 32 (Yaci Registry first-match twin) was skipped; E3 remains **NOT RUN / UNKNOWN**.
5. The production MintPolicy, PrizeValidator, TypeScript loader, script artifacts, hashes, workflow and deployed state remain unchanged by this diagnostic sequence. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.17 Owner test-only import correction and exact-head reruns (2026-12-26)

After Haskell #480 independently reproduced the `DeserializedCode` import failure, the owner advanced the shared branch from `eea01afb9f4ab38268cbfafe661c70193fd64c35` to [`fa6bc29a230cd84027c1163f75996adbb066f0eb`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/fa6bc29a230cd84027c1163f75996adbb066f0eb), commit title `test(agent-b): import raw UPLC code constructor correctly` (2026-12-26 06:27:13 UTC).

The commit changes exactly one line in `plutus/test/MintPolicyB1ValuePreservationTest.hs`:

- Before: `import PlutusTx.Code (CompiledCode, DeserializedCode (..), getCovIdx, getPlc)`
- After: `import PlutusTx.Code (CompiledCode, CompiledCodeIn (DeserializedCode), getCovIdx, getPlc)`

The corrected line is present on the current shared branch; the test file blob is `139714fbe60df539b9ff3dbd661f019acd31c4cc`. This is an owner-authored **test-only import correction**. It does not alter `plutus/MintPolicy.hs`, `src/loadValidator.ts`, the production parameter ABI, validator logic, script artifacts, hashes, workflow configuration, or deployed state. Agent B did not write the shared source change.

Two exact-head push runs have started on `fa6bc29`:

- Haskell Semantic Conformance [run `51909160171`](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160171), job `160490186442`. At the latest poll the job was **IN PROGRESS** in step 3 (`Setup Haskell`); MintPolicy step 6 had not started.
- Cardano Integration Lab [run `51909160197`](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160197), job `160490187025`. At the latest poll the job was **IN PROGRESS**; step 11 (`Compile Claim validator source conformance`) and later MintPolicy CEK/Yaci steps 12 and 32 were still pending.

**Current classification:** the earlier #480/#3143 result remains `HARNESS_IMPORT_FAILURE / NO CEK RESULT` for their exact tested HEAD `eea01afb`. The new `fa6bc29` source has the indicated import correction, but its Haskell and Cardano tests have not yet reached the probe. There is therefore still no indexed CEK result for parameters 1–5 on the new HEAD, and no new E3 Yaci Registry result. Do not mark the correction as validated until the exact-head runs execute the relevant steps and their logs are inspected.

**Next evidence gate:** inspect Haskell run `51909160171` step 6 for compilation and per-index CEK output, then Cardano Lab `51909160197` steps 12 and 32 for the CEK and Yaci twins. Keep the existing Issue #49 boundary: **P0 / OPEN / IMPLEMENTATION BLOCKED**. No ABI or production-source repair is authorized by this test-only import fix.


### 10.18 Exact-head MintPolicy parameter ABI probe — all five ScriptHash positions confirmed by CEK (#51909160171)

Haskell Semantic Conformance [run `51909160171`](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160171), job `160490186442`, checked out exact shared HEAD `fa6bc29a230cd84027c1163f75996adbb066f0eb`. The MintPolicy test compiled and completed successfully. Its exact test suite was `mint-policy-b1-value-preservation-tests`; the log reports a typed positive control followed by five isolated negative applications.

The positive control applies the actual `compiledPolicyFactory` with typed Haskell `ScriptHash` constants and evaluates successfully. For each negative case the test uses raw UPLC application to insert one `BuiltinData(B bytes)` constant, while the other four hash parameters remain typed. It emitted these five exact per-index markers:

- `CONFIRMED ABI TYPE MISMATCH: hash parameter 1` — CounterHash.
- `CONFIRMED ABI TYPE MISMATCH: hash parameter 2` — PrizeHash.
- `CONFIRMED ABI TYPE MISMATCH: hash parameter 3` — RegistryHash.
- `CONFIRMED ABI TYPE MISMATCH: hash parameter 4` — TreasuryHash.
- `CONFIRMED ABI TYPE MISMATCH: hash parameter 5` — B1PoolHash.

For all five, the CEK diagnostic says it could not unlift the supplied data as the expected bytestring. The test then prints `ALL COMPILED MINTPOLICY B1 VALUE-PRESERVATION AND PARAMETER-ABI PROBES PASSED` and Cabal reports the suite PASS.

**Evidence classification: E2 compiled-Plutus CEK confirmation for all five factory hash positions.** The negative checks require both “bytestring” and “data” in the rendered CEK error; they are not structured comparisons to one fixed error constructor. More importantly, this does not repair production code. The underlying factory still expects five typed `ScriptHash` values, while the Lucid `Data[]` parameter boundary supplies Plutus Data constants.

The paired Cardano Integration Lab [#3144 / run `51909160197`](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160197), job `160490187025`, demonstrates the effect at the Yaci/Ogmios evaluator boundary. Step 32 (`Execute Haskell MintPolicy Registry first-match Yaci characterization`) fails during `EvaluateTx`, before submission, with `expected: bytestring; actual: data` at Mint purpose. This is **PRE-SUBMISSION EVALUATOR FAILURE / NO REGISTRY FIRST-MATCH LEDGER RESULT**. It does not show that first-match passed or failed on ledger, and it does not identify which one of the five indices generated Yaci's `5872...` bytes.

### 10.19 Cardano Lab #3144 — native-Yaci Registry and Aiken SyncBeacon evidence

Cardano Integration Lab [#3144 / run `51909160197`](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160197) completed with overall FAILURE on exact shared HEAD `fa6bc29`. The overall failure is scoped to the Haskell MintPolicy Registry first-match step 32 described in §10.18. Other earlier/later steps completed and must be classified individually, not flattened into a single “Cardano failed” statement.

Artifact: [immortal-cardano-lab-evidence #17896969067](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160197/artifacts/17896969067), 303,400 bytes, SHA-256 `60466d774b12a633f585f5c1dc77c9671aea55420d428dacafbadfdb7c68ecff`.

#### Haskell V2 BeaconRegistry — successful local-Yaci ledger submissions (step 31)

Step 31 (`Execute B0 BeaconRegistry adversarial Yaci ledger characterization`) completed successfully and emitted `CHARACTERIZATION_COMPLETED`. Its source is `audit/cardano-integration/beacon-registry-adversarial-ledger-trace.ts`, blob `4478b99e964c6d31ef80614044f6609eab38ecac`; it executes the checked-in Haskell V2 `plutus/out/beaconRegistry.plutus.json` against ephemeral local Yaci and records transaction hashes plus resulting UTxOs.

Observed outcomes:

1. Three Pending Registry outputs for the same target/round were created by an ordinary signed wallet payment to the Registry script address. No Registry spending validator or minting policy executed during that bootstrap. The competing Pending output was still unspent after the two later publications.
2. A separate BeaconReady-shaped Registry output was also created by an ordinary wallet payment, without attaching or executing the Registry validator. This proves permissionless creation of the datum-shaped output at the script credential; by itself it does not prove a consumer accepts that reference.
3. A balanced `RegistryPublish` transaction was evaluated, signed and submitted. It consumed a Registry output with 6,000,000 lovelace and left the Ready continuation with 5,000,000 lovelace, while returning at least 1,000,000 lovelace to the signer wallet. The Registry Value delta was therefore accepted by local Yaci.
4. A second signed and submitted `RegistryPublish` consumed a Pending datum with `brRound = 41` and `btRound(target) = 42`, and produced a Ready continuation preserving that mismatch. The publication was accepted by local Yaci.

These are **E3 local-Yaci ledger characterizations** of the checked-in Haskell V2 BeaconRegistry validator, not merely CEK observations. They are confined to synthetic values, a deterministic ephemeral wallet and local devnet; they are not Preprod/Mainnet evidence or an authorized implementation change.

The exact source mechanism is visible in `plutus/BeaconRegistry.hs`, blob `184f4178139dde01845853dcc0ab51371949ec9b`: `validatePublish` requires a Pending datum, a signature matching the `brRelayerPkh` carried by that datum, a single continuing output, and continuity of target, derived beacon, commitment/context, `brRound` and relayer field. It does **not** compare `brRound` to `btRound target`, and it does not compare the input and continuing-output `Value`. Because the creator supplies the Pending datum's relayer key, the signature check does not establish an independently pinned publication authority.

#### Aiken V3 Reveal consumer — fake Ready reference accepted (step 47)

Step 47 (`Execute Aiken V3 SyncBeacon adversarial local-Yaci characterization`) completed its full 14-case harness. It operates against the isolated Aiken Plutus V3 candidate entrypoint `reveal.pre_rich_reveal.spend`, not a deployed replacement. Its source is `audit/cardano-integration/aiken-sync-beacon-ledger-trace.ts`, blob `eda93eb049cda6c9a515facc110640bba22b6903`; the Aiken reader is `poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak`, blob `521c652e4f465080863bcbd78864baf9b39037d0`.

The exact test route is verified in `poc/aiken-reveal-parity/validators/reveal.ak`, blob `273ebc541aa1b91cb5c49516da8d05aa6b7e1659`: the parameterized `pre_rich_reveal` validator imports `immortal/sync_beacon_transaction` and dispatches `PrizeAction.SyncBeacon` directly to `sync_beacon_transaction_is_valid`. The test trace supplies constructor `c(0)`, which is the first `PrizeAction` variant `SyncBeacon` in `reveal_types.ak`. Thus this is an executed **SyncBeacon branch of the Aiken V3 PrizeValidator candidate**, not merely an inference from the trace filename and not the separate Reveal action.

The test first creates a Ready-shaped Registry UTxO via an ordinary wallet payment to the Registry script credential. The fixture explicitly records that the Registry validator was neither attached nor executed and that authenticated provenance is false. It then uses this output as the one Registry reference in an Aiken V3 PrizeValidator candidate transaction with the SyncBeacon redeemer. Local Yaci **accepted** the transaction and returned hash:

`e1c7755fc8a027e253ed26f7d1779a34e6749e460c5a8dc377cd061a51c83125`

The completed 14-case evidence packet reports:

- `fakeReadyAccepted = true`
- `multipleRegistryReferencesAccepted = false`
- `invalidRegistryReferenceAccepted = false`
- `duplicateStructureAccepted = false`
- `immutableMutationAccepted = false`
- `valueMutationAccepted = false`
- finding: `UNAUTHENTICATED_READY_REFERENCE_ACCEPTED_BY_AIKEN_SYNCBEACON`
- `deploymentGateClosed = true`

**Evidence classification: E3 local-Yaci acceptance for this exact isolated Aiken V3 candidate and synthetic fixture.** It is a release-blocking candidate security finding, but is not evidence that the Aiken prototype has been deployed or that Haskell V2 consumers have the same behavior.

The Aiken source makes the missing predicate explicit. `registry_reference_matches` checks only `payment_credential == Script(registry_hash)`; `read_registry` rejects zero or multiple matches but, for exactly one, decodes the datum and returns it. The source comment states that a reference input does not execute its spending validator and that script-credential cardinality does not authenticate Registry UTxO provenance. A state token or equivalent authenticated initialization/governed provenance anchor remains a separate release blocker. The Aiken reveal entrypoint itself is documented in `validators/reveal.ak` as an isolated Plutus V3 parity prototype, not a deployable replacement.

#### Other #3144 step disposition and boundaries

- Step 12 (MintPolicy Counter lookalike CEK) **PASS**; this is compiled CEK evidence, not ledger submission.
- Step 31 Haskell V2 BeaconRegistry local-Yaci characterization **PASS** with the observed gaps above.
- Step 32 Haskell V2 MintPolicy Registry first-match Yaci characterization **FAIL before submission** on the confirmed Data/bytestring parameter ABI.
- Step 36 Aiken V3 Reveal preflight **PASS**.
- Steps 38 (TicketRevealed), 41 (FundTreasury), 43 (TicketIssued), 44–46 (Pending/Reveal Loss/Reveal Win Expire), and 51 (TicketClaimed) paired Aiken V3 Prize + B1 Pool local-Yaci paths **PASS** for their named fixtures only.
- Step 47 Aiken V3 PrizeValidator SyncBeacon-action adversarial harness **completed**: `validators/reveal.ak::SyncBeacon` dispatch executed, but its fake Ready security property was **accepted**; harness completion is not security approval.
- The downstream Claim candidate qualification step 52 was **SKIPPED** after the earlier required gate failed; do not report it as an Aiken Claim verdict from this run.

#### Fresh Aiken V3 build qualification

Separate V3 Carrier Build Qualification [run `51909160214`](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160214), job `160490247721`, completed **SUCCESS** on the same source commit. It explicitly removed pre-existing V3 artifacts, built Plutus scripts from the exact checkout (step 7), verified compiled artifacts and generated build provenance (step 8), then uploaded the source-bound qualification packet (step 9). This closes the earlier cache-only limitation for this specific fresh build gate. It does not close the SyncBeacon provenance finding, and it does not constitute deployment/Preprod qualification.

**Overall security disposition remains NOT GREEN.** Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**. The E2 MintPolicy parameter results, E3 Haskell Registry findings and E3 Aiken candidate finding are distinct evidence tracks; none authorizes ABI, validator, datum/redeemer, deployment or on-chain changes.


### 10.20 Owner decision pack — reconcile prior directions, hard gates and remaining choices (2026-12-26)

**Purpose.** This section turns the prior Issue #49 owner directions and the new exact-head evidence into one decision register. It does not reopen decisions already made, invent a trust root, select a proof system, or authorize implementation. The controlling status remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.

#### A. Directions already given by the protocol owner — do not reopen as options

The following are recorded owner directions in Issue #49 comments. They are design constraints, not evidence that the required Cardano implementation exists:

1. **One Factory per PRE-RICH game/deployment namespace; one Registry UTxO per round.** Separate round Registry instances may coexist. The Factory is the serialized round-opening lane; publication and later lifecycle transitions for already-open rounds use their own Registry UTxOs. See [owner direction, 2026-11-08](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717381867).
2. **Factory STT + per-round identity token is the selected design track.** The Factory multi-validator's script hash is intended to be its STT minting policy ID. Bootstrap mints one Factory thread token; each successful OpenRound mints exactly one per-round identity. The policy namespace is the Factory/game instance; the identity key is the domain-separated numeric round. The complete `BeaconTarget` remains bound and checked field-for-field. See [owner direction](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717381867).
3. **Round progression is contiguous.** The next opening is `lastRound + 1`. A skipped round requires an explicit `SkipRound` transition that consumes/advances the Factory state. No implicit gaps, manual operator skips, out-of-order opens, or reopening skipped rounds. Skip authorization must derive from canonical rules/config, not an operator's discretion. See [owner direction](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717381867) and [permissionless clarification](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717492532).
4. **OpenRound is permissionless and automatic.** Any eligible subject may construct, relay and submit a valid OpenRound. The Factory independently validates canonical state, the exact target and the transition. A single `RoundDefinitionAuthority` PKH, B1 publisher, relayer, maintainer or keeper signature is **not** required for each round. The interim per-round signer idea was expressly rejected as a privileged gate; it must not be reintroduced under another name. See [owner clarification](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717492532).
5. **G1 is a governance/configuration-state prerequisite, not a signer slot.** Application governance may establish/change long-lived rules through its canonical lifecycle. OpenRound reads the currently adopted, authenticated configuration; it does not require a new vote/admin approval per round. The governance-to-Cardano capability is not implemented yet, so the Factory is not deployment-ready. See [governance trust-root audit](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717518494) and [snapshot authenticity audit](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717544912).
6. **B1 publisher authority is profile-scoped, not Factory-sequencing authority.** When a B1 round is selected, its publisher identity is fixed by the authenticated configuration and applies only to observations for an already-opened target. It cannot create/open a round, choose the target, authorize skips, or become economic authority. B1 is an autonomous path and must not wait for B2/B3.
7. **B1/B2/B3 are autonomous per-round assurance profiles under one shared namespace sequence.** The Factory identity/lifetime identifies the namespace and one monotonic round cursor; the profile is selected for each new round under canonical adopted policy, then frozen for that round. The intended preference order is `B3 VERIFIED → B2 ATTESTED → B1 AUTHORIZED → HALT`. A B1-only first deployment is bounded rollout scope, not a permanent system-wide or Factory-lifetime restriction. No independent per-profile Factory STTs may fork the same logical round sequence. The exact cross-profile topology and immutable profile/registry binding are Agent B design work; token encoding, datum fields, ABI and script topology are not selected here. See [owner clarifications](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8109695380) and [shared namespace clarification](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8109817954).
8. **D4 representation boundary.** Preserve the existing seven-field `BeaconRegistryDatum` as the first option; carry the per-round identity asset in `Value`. `GameRoundCommitment` remains off-chain under the current schema and must never be described as ledger-authenticated. No trust-mode meaning is to be overloaded into `btVersion`. See [design comparison](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6713949982) and [OpenRound boundary](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6714052413).
9. **Bootstrap is one-shot, not ongoing authority.** A seed UTxO may establish the Factory STT, but it is finite provenance only. It must not leave an administrator, pause, upgrade, arbitrary mint/burn, target-selection or privileged recovery path. Initial genesis/configuration must be pinned and independently reproducible. See [owner clarification](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6717492532).

These directions close the architecture-choice question. They do **not** close G1/G2 proof design, deployment configuration, publisher rotation, legacy migration, implementation feasibility or authorization to write source.

#### B. G1 — canonical governance/configuration state: exact blocker

G1 requires a Cardano-verifiable proof that the Factory is reading the currently adopted PRE-RICH application rules/configuration, not an off-chain claim that a vote passed.

The normative governance behavior must be preserved, not reselected here: the eligible PRE voting snapshot is fixed at voting start; voting weight is linear PRE; delegation is direct/non-recursive/weight-conserving; GOV-16 requires at least 25% quorum and strictly more than 50% ordinary approval among Yes+No (abstention contributes to quorum, not approval); GOV-17 fixes temporal/snapshot and emergency boundaries; GOV-18 keeps decision, adoption, conformance and canonicalization as distinct lifecycle stages. A vote alone is not the canonical application state.

The implementation gap is material:

- `IMMORTAL/governance/Governance.hs` is a Haskell state-machine/reference model. `EntityId` is an integer; the supplied snapshot weight list is not bound to authenticated Cardano credentials or proved complete against PRE balances at the exact snapshot.
- Structural checks on a supplied snapshot do not prove that no eligible ledger entity was omitted, duplicated, split or double-counted.
- `GovernanceAuthorization.authorizationValid` classifies actor/event combinations; it does not itself verify an on-chain credential/signature. Non-empty evidence-reference strings are not proofs.
- The current Plutus export set has no Cardano governance validator/canonical-governance-state carrier that the Factory can consume as an authenticated reference.
- Therefore neither Haskell replay output, JSON events, an off-chain Merkle root, a publisher signature, nor a bare configuration hash is a substitute for the missing ledger-verifiable capability.

**G1 minimum acceptance contract:**

1. Bind each eligible voting entity to an authenticated Cardano credential and the PRE balance/weight at the exact immutable voting-start snapshot.
2. Prove denominator completeness as well as per-entity authenticity; prevent omission, duplicate counting, split/aggregate identities and invalid delegation weight.
3. Enforce the frozen GOV-16/17/18 rules, timing, challenge/finality, adoption, conformance and canonicalization on a Cardano-verifiable path. Preserve the separation between voting outcome and adopted canonical state.
4. Materialize a versioned, authenticated application-config state (or equivalent state root) that binds the game/deployment namespace, ruleset/config commitment, `lastRound`/progression and skip policy, target-derivation contract, versioned per-round profile-selection policy (preferred/minimum/allowed profiles and fallback order), and the Factory/Registry script topology.
5. Update that state only through a verifiable canonical governance transition. OpenRound reads it permissionlessly; it does not require a new vote or operator signature for each round.

**G1 design stop:** no lock/wrapped-PRE voting substitution, snapshot publisher, committee signature, administrator key or per-round signer may be introduced as an implementation shortcut. A custodial or changed voting representation would require a separate normative decision because it changes the frozen non-custodial PRE snapshot contract. No proof system is selected in this document.

#### C. G2 — canonical BeaconTarget derivation and Materios source binding: exact blocker

G2 must establish which exact target belongs to the next Factory round, and why that target is canonical. It is not enough to authenticate a publisher after somebody has selected the target.

**G2 minimum acceptance contract:**

1. A deterministic rule, committed in the authenticated G1 configuration, maps the next application round to the exact `BeaconTarget`: network, numeric round, `mainchainRef`, and version. The mapping must be reproducible and cannot be selected or altered by a caller, keeper, B1 publisher, RPC response, SDK default or frontend.
2. Bind the target to the exact Materios checkpoint/anchor identity and state that the application rule intends for that round. If `mainchainRef` identifies an anchor, the verifier must establish both the selected key and the authenticated value; a storage proof for a caller-selected key alone does not establish that it is the canonical anchor for the round.
3. Where Materios canonicality is required, verify the real finalized header and GRANDPA context, historically correct authority set/set-id, native selector/execution result and enactment, activation block hash **and** number, ancestry and quorum, then the associated state/storage proof. Verify the key/value relation and bind the resulting record to the exact round/config/network/version. Synthetic fixtures, SDK conventions and publisher signatures are not a real witness.
4. Fail closed when target selection, finality, storage, key/value binding or round binding is absent, stale, conflicting or unverifiable.
5. Keep all assurance profiles separate: B1 authorizes a configured publisher's observation for an already-fixed target; B2 requires its own attestation contract; B3/B4 require publisher-independent canonicality proof. No profile's result may be inferred from another profile's evidence.

The current B3-A source audit reports the public RPC as header-archive/state-pruned with no exposed historical GRANDPA/execution-proof transport for the examined target. The operator-local Full Node path is the recorded primary acquisition route, but the real target witness still has to be materialized and independently verified. See [Issue #49 target-source revalidation](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6817241935) and the [B3-A triangulation record](https://app.notion.com/p/3f6c4454d6d581e5b818f9ab312fce7e).

#### D. Remaining owner decisions — only the items not already settled

| Decision still required | Proposed safe default for review | Why it remains open |
|---|---|---|
| Namespace-wide profile selection/topology | One shared Factory state thread and cursor; select a policy-permitted profile per new round and bind profile/policy version immutably to that round. Profile-specific verifier/Registry paths may exist only if subordinate to the single uniqueness mechanism. | Owner has settled the logical uniqueness boundary and required semantics, but the non-circular topology, cross-profile Registry identity binding and consumer validation contract remain Agent B design work; no token/datum/ABI representation is chosen. |
| Legacy Registry/ticket migration (D4) | New consumers must reject old Registry outputs lacking the Factory identity token. Do not auto-wrap or relabel them. Existing tickets/Registry UTxOs remain explicitly legacy/unsupported by the new identity path until a per-network live-state inventory supports an approved expiry or authenticated migration policy. | Current Pending/Ready UTxOs were permissionlessly created and lack authenticated provenance. A normal payment cannot make them authentic. The owner must decide whether to let the legacy lifecycle expire, preserve a segregated legacy path, or authorize a separately proved migration. |
| B1 publisher rotation/revocation | Publisher changes only through a versioned canonical governance/configuration transition; no operator key or relayer-side override. | The identity is fixed in the Factory state, but rotation timing, treatment of already-open Registry rounds, and revocation semantics are not yet specified. |
| Factory genesis/bootstrap record | Pin exact seed out-ref, initial Factory policy/script hash, Registry credential, namespace, an explicitly owner-authorized **genesis configuration** commitment with `allowedProfiles = {B1}` for the first bounded rollout, the B1 publisher only because B1 is initially enabled, and reproducible artifact/toolchain hashes. Unless the full GOV lifecycle has completed, do not label this genesis configuration as a GOV-18-adopted decision. A separate, explicitly ratified bootstrap rule is required before it can serve as the active initial configuration for production OpenRound; see §10.47. This is not a permanent Factory-code or Factory-lifetime lock. | No exact seed, deployment instance, or initial canonical config commitment has been approved for deployment. Later B2/B3 activation is intended to occur through a new canonical, versioned G1 policy/config transition that adds the approved verifier identities and updates allowed-profile/floor/fallback semantics while retaining the same H_F state thread and round cursor. That activation boundary remains OPEN until G1 provenance, verifier authorization, consumer/hash rebinding and migration/activation tests are specified and passed; the fact that candidate Factory state can store verifier identities does not prove that such a transition exists. |
| Target selection policy details (G2) | The application config deterministically defines the target source and checkpoint/anchor mapping; any missing source proof stalls opening. | The exact Materios selection inputs, target-to-checkpoint relation and verified proof route are not yet evidenced. |
| Multi-game future compatibility | One Factory per game/deployment namespace for this ABI generation. | A shared multi-game Registry would require every consumer and persistent representation to bind `gameId`; the current seven-field datum does not. This is not a reason to append a field silently. |

The contiguous-round rule, explicit `SkipRound`, per-game Factory namespace, shared Factory sequencing/uniqueness boundary, per-round profile selection under canonical policy, permissionless submitter boundary, seven-field datum preference and rejection of a privileged per-round signer are **not** open choices in this decision pack; they are the recorded owner direction. The exact representation/topology for profile binding remains open design work.

#### E. Consumer, ABI, size and implementation gates — not waived by the design direction

- All readers must enforce the same identity contract: exact Registry credential; Factory policy ID and expected domain-separated round token; token quantity exactly one; exactly one matching reference input; datum/target/status binding; fail-closed inline/hash datum decoding; no first-match behavior. This includes active Haskell V2 `MintPolicy.hs`, Haskell V2 `PrizeValidator.hs` while it remains active, and the Aiken V3 SyncBeacon branch. Off-chain selectors in `src/mint.ts`, `src/gameFlow.ts` and `relayer/beaconRegistrySelection.js` are conveniences, not authority.
- The current active Haskell V2 Registry/MintPolicy path is not automatically replaced by Issue #48's Aiken V3 PrizeValidator migration. Every retained consumer needs an explicit compatibility/security disposition and exact script-hash/reference rebinding plan.
- The MintPolicy factory ABI is independently known to be incompatible with the current Lucid Data[] application for all five typed `ScriptHash` parameters (E2 CEK); the Yaci Registry first-match test still fails before submission on that boundary. Factory work must not obscure or falsely claim to repair this separate blocker.
- Before a source write, measure a fresh same-source/same-toolchain Factory build, raw-byte provenance, serialized transaction sizes against the 16,384-byte Cardano ceiling, parameterization order, script-hash dependency graph and reference-script publication feasibility. The STT/shared-script-hash approach is a circularity-avoidance candidate, not an exemption from measuring the actual compiled topology.
- Any implementation remains subject to independent review, adversarial local-Yaci positive/negative twins, cross-consumer parity, complete evidence/JEV registration and a separately serialized write authorization with exact starting HEAD, changed-path allowlist, single-writer handoff, ABI/hash impact and stop conditions.

#### F. Required sequence from here

1. Produce independent, source-backed G1 and G2 proof-design reviews against the already-frozen governance and permissionless contracts. Do not invent a signer or use the publisher as target authority.
2. Resolve the legacy-state treatment, B1 publisher rotation/revocation, and exact genesis/bootstrap manifest with the protocol owner.
3. Prove feasibility of the Factory/Registry/consumer script topology and size/hash/rebinding plan without changing protocol semantics.
4. Only after G1/G2 and D4 gates are closed, request a separate serialized implementation slot. No source, ABI, artifact, workflow, deployment, wallet or ledger-state change is authorized by this decision pack.

**Disposition:** architecture direction is reconciled; G1 and G2 remain blocked; D4/bootstrapping still have owner decisions; **Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.21 G1/G2 feasibility — current evidence versus the missing proof chain (2026-12-26)

**Classification:** source-backed feasibility/status audit. Reviewed source HEAD: work/immortal-green-closure @ fa6bc29a230cd84027c1163f75996adbb066f0eb. No source, workflow, ABI, proof parameters, network state or deployment was changed. This section does not alter the owner directions in §10.20.

## A. G1 — what the current Cardano/Mithril work actually proves

### A.1 Existing evidence, correctly scoped

| Evidence | Exact result | What it establishes | What it does not establish |
|---|---|---|---|
| M1-A dual-node Whole-UTxO / process provenance | [Run #36](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50710846875), tested HEAD bde34661aa9d2a5e6f154b1c1ffa0b233dc89004, 110/110 tests and 29/29 evidence digests PASS | Two Cardano/Ogmios processes on one ephemeral GitHub runner agreed on one private-devnet point; their synthetic M1TEST index matched each local Kupo index | No external host/operator independence; no production PRE asset or entity model; no full-set Kupo comparison; original raw WebSocket bytes not retained; no cryptographic non-membership/completeness proof. The report correctly retains authority NOT_ESTABLISHED, operatorIndependence NOT_ESTABLISHED, productionCompletenessClaim false. |
| M1-B Mithril release-Preprod bootstrap probe | [Run #7](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50719479878) | The pinned official Mithril client verified the release-Preprod certificate chain and one immutable file from a Cardano DB snapshot | Not a full DB restore, not ledger/volatile state, not the last immutable file, not a current full UTxO set and not source authority. |
| M2-A0 official Mithril IVC client test | [Issue #49 result](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-7932554043), 2026-12-22 | Official client 0.14.7+ef6592f returned exit code 0 for one real Cardano Preview transaction-inclusion proof under the pinned ivc-snark-preview trust inputs; input tx e1980976296174f4eadfee32743eaab269b7666c24d0e5d949ec16b0f5828c86 | Not a custom PRE snapshot certificate, not full UTxO enumeration, not a non-membership proof, not an on-chain Plutus verifier, not Preprod/Mainnet qualification, and not a Cardano-verifiable governance state. |
| M1-B independent Preprod host preflight | Current record says NOT_RUN; see [preflight contract](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/docs/COORDINATION/AGENT-B-M1B-INDEPENDENT-PREPROD-HOST-PREFLIGHT-2026-12-21.md) | The measurement/attestation contract and guarded manual workflow exist on the working branch | No qualifying external host/operator attestation, no restore, no independent full-node reconstruction, no source-authority promotion. The workflow, its script and its test are absent from the current curated main tree (b6abdff453ce45c8ba8fbf4de425ced9b7825f32) and present only on work/immortal-green-closure at fa6bc29. Its own dispatch guard requires refs/heads/main; the workflow listing metadata alone is not a successful run. No host was selected or provisioned. |

The correct next M1-B operation is still the separate-host preflight, independent evidence review, then a separately authorized restore/reconstruction. A full node reconstructed from a Mithril-verified immutable range and replayed/caught up by Cardano consensus would provide an **independent computational reference** at an exact point. It would still not be a succinct cryptographic non-membership proof for every absent UTxO. The workflow is not currently runnable from the existing main snapshot because the workflow and support files are not in that tree. PR #70 is a docs-only PR based on the working branch; it is not a promotion vehicle for this workflow. Do not add the M1-B source to PR #70 or bypass the existing promotion/coordination boundary.

### A.2 Standard Mithril artifacts cannot be promoted into a PRE census

The current official Mithril certification model supports pluggable data modules, but the documentation says a new module requires significant work and must be deployed on the signers (the majority of registered SPOs), aggregators and clients before end-to-end certification can occur ([Mithril certification](https://mithril.network/doc/mithril/advanced/mithril-certification/)).

The existing built-in artifacts have different claims:

- Standard Cardano DB certification signs the Merkle root of hashes of immutable files. The current specification explicitly excludes the last immutable file, ledger state and volatile database because they are not deterministically computed by the Cardano node; the client verifies membership of downloaded immutable files, not a current complete UTxO census ([Cardano node database certification](https://mithril.network/doc/mithril/advanced/mithril-certification/cardano-node-database/)).
- Cardano blocks/transactions certification proves membership of selected blocks or transactions and includes signed tip-depth information. It does not enumerate every PRE-holding UTxO or prove the absence of an omitted holder/output ([Cardano blocks and transactions](https://mithril.network/doc/mithril/advanced/mithril-certification/cardano-blocks-and-transactions/)).
- Mithril stake distribution represents stake pools/SPOs and their share of Cardano stake, not the complete set of PRE token balances grouped by PRE-RICH governance entity ([Mithril glossary](https://mithril.network/doc/glossary/)).

Therefore M2-A0 is a useful cryptographic primitive/client-integration result, but it does not remove G1-B completeness or G1-D credential-binding requirements.

### A.3 Current SNARK status and implications for M2

Mithril's current documentation still labels both non-recursive and recursive SNARK aggregation as **unstable**; the recursive variant is the one intended to verify the whole certificate chain with one proof ([Recursive SNARK](https://mithril.network/doc/next/mithril/advanced/mithril-protocol/aggregation/recursive-snark/), [aggregation flavors](https://mithril.network/doc/next/mithril/advanced/mithril-protocol/aggregation/)). The 2026-12-14 dual-Genesis-key update adds a Schnorr-friendly Genesis key alongside the existing Ed25519 key: the existing Ed25519 key remains valid for current clients, while the Schnorr half is used inside SNARK circuits when SNARK certificates are activated ([Mithril dual Genesis keys, 2026-12-14](https://mithril.network/doc/dev-blog/2026/12/14/dual-genesis-keys/)).

This makes the Preview M2-A0 test more relevant, but it does not make the feature production-qualified or establish Plutus compatibility. A production G1 M2 gate still needs, at minimum:

1. a custom PRE certification module with a frozen canonical entity/balance mapping and exact PRE policy/name;
2. independent per-signer reconstruction from a common finalized Cardano point, with completeness/rollback/disagreement controls;
3. a real certificate from the deployed module on the intended trust network, using the currently required dual-Genesis/circuit-key registry inputs as appropriate;
4. an on-chain proof verifier for the exact public inputs, circuit keys, genesis binding and snapshot statement;
5. actual Plutus V3 CEK, CPU/memory, datum/reference-data and full transaction-size measurements, plus adversarial vectors. The recursive verifier must fail closed if it exceeds the ledger budget; an off-chain client PASS cannot be substituted.

### A.4 G1 disposition

- Exact voting-start → Cardano snapshot point: **NOT SPECIFIED / NOT PROVED**.
- PRE holder/entity identity and cross-address aggregation: **NOT FROZEN / NOT PROVED**.
- Complete PRE asset census: **M1-A PRIVATE-DEVNET PROTOTYPE ONLY**; independent M1-B not run.
- Custom Mithril PRE certification module: **NOT IMPLEMENTED / NOT DEPLOYED**.
- Voter/delegation credential binding and full GOV-16/17/18 ledger lifecycle: **NOT IMPLEMENTED ON CARDANO**.
- Canonical, versioned PRE-RICH application-config state consumable by Factory: **NOT PRESENT AS A LEDGER-AUTHENTICATED GOVERNANCE CAPABILITY**.

**G1 remains BLOCKED.** The next valid evidence sequence is M1-B independent host → full-node reconstruction and exact-point complete-set comparison → canonical PRE entity/census specification → custom Mithril module test → Plutus verifier feasibility. Passing an earlier stage does not skip a later one.

## B. G2 — current target and Materios proof components

### B.1 The target is encoded, not derived

At the reviewed source HEAD:

- src/beacon.ts, blob 4ad58dedb68bb3db1b52900b113126105dcd8766, defines BeaconTarget as (networkId, round, mainchainRef, version). encodeBeaconTarget encodes the four supplied fields; it does not determine the correct mainchainRef or select a Materios checkpoint for a PRE-RICH round.
- src/createRound.ts, blob 4112d87b7b6d88d77da0bbaee5ed2e172527609e, still accepts target and relayerPkh from its caller and creates Pending by an ordinary payToContract. It does not consume an authenticated governance/configuration state or a Factory authorization.

Thus the current application path does not derive or authenticate the target before creating Pending. This is consistent with the previously recorded G2 contract: the owner must still define the semantic meaning of mainchainRef and the deterministic round → checkpoint/anchor selection rule. No schedule, block formula or alternate signer is inferred here.

### B.2 Existing Materios components are useful but stop at explicit trust boundaries

| Component | What the source does | Explicit remaining boundary |
|---|---|---|
| capture-finalized.ts, blob bd9bf935ca70e31b4d0e66c345bf3e55b4ae0250 | Reads chain_getFinalizedHead, header/runtime, authority list/set ID and available raw GRANDPA evidence at one exact block hash | Its header comment and emitted packet treat raw proof bytes as untrusted; no cryptographic GRANDPA verification or authority-transition provenance is performed by capture. |
| capture-anchor.ts, blob 3a953606393bcd94eaa82d00381976709c8193ce | Reads a requested header, AnchorRecord storage value and state_getReadProof at the same requested block hash | Explicitly leaves independent trie proof verification, GRANDPA finality, authority-set provenance and B3 closure open. |
| poc/materios-execution-verifier/src/storage.rs, blob 907d85f12a8f46cfd011d57e855ec50956cab024 | Uses native Substrate read_proof_check to validate one SCALE storage proof for a supplied state root, key and expected value | The caller must bind the state root to the exact historical header and key/value to the intended record; verifier does not decide finality, authority provenance, runtime identity or canonicality. Tests use synthetic in-memory state. |
| capture-verify-execution-proof.ts, blob 7e3abd2dc091f000ca048b9e3f0cb186908ad260 | Verifies an execution proof against supplied stateRoot/WASM and matches exact call data/result | Emits EXECUTION_PROOF_VERIFIED_ONLY; header/stateRoot authentication, GRANDPA finality/authority transition, deployed runtime/source correspondence, selector semantics and full B3 composition remain open. |
| poc/materios-grandpa/src/finalityProof.ts, blob b6956505e2862e0d9c9dc1012c86611850eb0e0a | Verifies FinalityProof target, GRANDPA justification, signature/quorum/ancestry and checkpoint bridge | Requires an already authenticated TrustedAuthorityState; it does not create that trusted state from Materios genesis or prove its transition. |
| poc/materios-grandpa/src/authority-transition.ts, blob e7c9a7b079c80764267d35e2d4518147bfb8732a | Defines the statement, public inputs, structural checks and an AuthoritySetTransitionProofVerifier interface | The source explicitly says the repository does not yet provide a cryptographic implementation of that interface. A typed/“verified” boundary is not a proof when the proof verifier is absent. |

The current source therefore contains reusable evidence collectors and lower-level cryptographic verification primitives, but not a composed, authenticated chain from Materios genesis → historical authority-set transition → finalized checkpoint/state root → canonical AnchorRecord → PRE-RICH round/BeaconTarget.

### B.3 Anchor key/value and canonical-round semantics remain separate from storage proof

The previous pinned upstream source audit (Materios commit 7d5c36e7dcd60824d84353e93df5d4a03c9c6c30, pallet blob 8116e8aa8eb0378add0d3ef18823299458492a24, recorded in [Issue #49](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-6817241935)) found that submit_anchor accepted caller-supplied anchor_id, content_hash, root_hash and manifest_hash, then checked only that the supplied key was unused before inserting. The Orynq SDK convention anchorId = SHA256(rootHash || manifestHash) was producer/verifier behavior, not a runtime-enforced storage-key relation.

I could not independently refresh that exact upstream source file through the connected GitHub source fetch during this pass (the repository endpoint redirected and the file view was unavailable). Consequently, treat the above as the **last pinned source observation**, not as a claim that the current Materios upstream HEAD was revalidated on 2026-12-26.

The security implications remain material until a new source pin or runtime proof supersedes the earlier finding:

- a valid storage proof can prove that a value exists at a key under a state root;
- it does not prove that the key/value is the unique canonical anchor for a PRE-RICH round;
- a deterministic key does not prevent first-submitter squatting if the runtime lets an arbitrary record occupy the key and permanently rejects overwrites;
- the application must bind the exact decoded AnchorRecord, key relation, selected checkpoint, network, version, round and adopted config, and test forgery/replay/front-running/denial-of-service as well as ordinary proof validity.

### B.4 G2 disposition

- Meaning of mainchainRef and adopted round → checkpoint/anchor selector: **OPEN / NOT ADOPTED**.
- Caller-free deterministic target derivation from canonical G1 config and authenticated Materios inputs: **NOT IMPLEMENTED**.
- Real Materios finalized header + historical GRANDPA authority transition: **NO END-TO-END VERIFIED WITNESS**.
- Runtime selector/execution proof: **partial PoC interfaces and captures; transition proof verifier implementation absent**.
- Storage proof: **one-key verification primitive exists**, but root/finality and semantic round/key binding remain external obligations.
- Canonical anchor ↔ exact PRE-RICH round/GameRound target relation: **NOT PROVED**.

**G2 remains BLOCKED.** Do not treat the presence of capture scripts, a stateRoot, a storage-proof packet, an RPC-reported finalized head, or a branded TypeScript result as a complete canonicality proof.

## C. Combined feasibility decision and next gates

The two gaps are independent:

- M1-B/M2 can improve G1's PRE electorate and adopted-config authenticity; they do not choose a Materios target.
- B3 finality/storage proof can authenticate a selected Materios checkpoint/record; it does not determine which checkpoint the adopted PRE-RICH application rule assigns to a round.
- Factory STT serializes competing openings and prevents duplicate use of one predecessor; it does not create governance authority or prove external target truth.

Therefore **the owner-selected Factory STT direction remains unchanged, but is not implementable/deployable until G1 and G2 are closed**. OpenRound must fail closed when either canonical config or exact target proof is missing; a signer, publisher, keeper, RPC, SDK default or off-chain replay must not fill the gap.

Next evidence work, without implementation or new branch creation:

1. **M1-B:** resolve the existing workflow's promotion-to-main dependency through the repository's existing coordination/review path; only then can its dedicated external host preflight be dispatched. Obtain real external host/operator/third-party evidence before any restore. No host or provider is assumed to exist.
2. **G1-M1:** independently reconstruct Preprod ledger state from a verified Mithril immutable bootstrap and consensus catch-up; capture raw complete Whole-UTxO responses at one exact common point; compare full sets with omission/truncation/duplicate/fork negative twins. Keep the report's non-membership limitation.
3. **G1-M2:** specify canonical entity identity and PRE asset census first; then prototype the custom Mithril module and the exact Cardano-verifiable public-input relation. Reuse the Dec-22 M2-A0 result only as a bounded client/certificate primitive. Measure the exact Plutus proof verifier against V3 CPU/memory/transaction limits; no off-chain-verifier downgrade.
4. **Profile-specific G2:** complete the B1 deterministic target/publisher-observation contract and the independent B2 target/attestation contract. For B3/B4, obtain the real Materios operator/full-node witness at the approved target; independently authenticate genesis, historical authority transition, GRANDPA finality, runtime and storage proof; define and adversarially verify the AnchorRecord key/value-to-round relation and target selector. The existing external B3/Materios branch remains separate and is not modified here. B3 proof work is not a prerequisite for B1 or B2.
5. **Only after G1, the shared namespace/profile-selection topology, D4 and each enabled profile's G2 contract are closed:** return to the existing owner decision/serialized implementation gate. An unselected profile's proof work is not a prerequisite for an independently qualified profile, but no profile may be enabled before its own acceptance gates pass. No production source, schema, ABI, script artifact, branch, workflow, deployment, wallet or ledger action is authorized by this feasibility section.

**Final feasibility status:** G1 = **PROTOTYPE ONLY / NO CARDANO-VERIFIABLE PRE CENSUS OR GOVERNANCE CONFIG**. G2 = **PARTIAL CAPTURE/VERIFICATION TOOLING / NO END-TO-END CANONICAL TARGET PROOF**. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.22 M1-B promotion matrix and PRE census executable contract (2026-12-26)

**Classification:** docs-only promotion/readiness analysis and non-normative technical contract. This section does not authorize a new branch, a direct write to protected main, a source promotion, provider provisioning, a Preprod restore, Mithril signer deployment, or on-chain implementation. It preserves all owner decisions in §10.20.

## A. M1-B independent host preflight — exact file-by-file boundary

### A.1 Current ref comparison

Observed current curated main: `b6abdff453ce45c8ba8fbf4de425ced9b7825f32`.

Observed working branch: `work/immortal-green-closure @ fa6bc29a230cd84027c1163f75996adbb066f0eb`.

The recursive Git tree at the current main SHA does **not** contain the M1-B independent-host workflow, its script, its tests or its coordination record. All four exist on the working branch. The GitHub Actions workflow metadata endpoint still lists the workflow as active and points to a main-branch URL, but that metadata is not evidence that the file exists in the inspected main tree or that a run succeeded. The exact tree check controls this status.

| Port order | Exact path | Working-branch blob SHA | Imports / dependencies | Main-tree status | Purpose |
|---:|---|---|---|---|---|
| 1 | `.github/workflows/m1-b-independent-preprod-host-preflight.yml` | `0d6c530fc9d5feb1a322853cd34c5244adb4da65` | `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`; Node 22 | ABSENT | Manual-only, read-only host preflight on `self-hosted, linux, x64, m1b-independent-cardano-preprod`; workflow guard requires `workflow_dispatch` and `refs/heads/main`; contents permission read-only. |
| 2 | `audit/cardano-integration/m1bIndependentHostPreflight.mjs` | `06b1f15e7f449c9d9b6e2fe8431e7f7e63ccf865` | Node built-ins only (`node:crypto/fs/os/path/child_process/url`) | ABSENT | Measures host profile; verifies pinned node/client versions, package/VKey digests and external/private file constraints; emits a report that deliberately retains source authority and host independence as NOT_ESTABLISHED. |
| 3 | `audit/cardano-integration/m1bIndependentHostPreflight.test.mjs` | `f05c5fa20635a399909f003a3c089a5daacb8118` | `node:test`, `node:assert`, the local preflight module | ABSENT | Negative/positive contract tests for host capacity, runtime, attestation, external VKey, operator separation and non-promotion of source authority. |
| 4 | `docs/COORDINATION/AGENT-B-M1B-INDEPENDENT-PREPROD-HOST-PREFLIGHT-2026-12-21.md` | `b7a75dcd0a0583d5b73959249fdcbbe275111781` | Markdown evidence/runbook | ABSENT | Host prerequisites, private attestation schema, manual review and post-preflight restore gates. |

**Dependency conclusion:** the script and tests are Node built-in-only; there is no package manifest change or application runtime dependency required by these four files. The workflow itself uses standard GitHub-maintained Actions. This makes four files the minimal observed source/document set for a bounded promotion review; it does not make the promotion itself authorized.

### A.2 What the workflow would and would not do

The workflow is `workflow_dispatch` only. It has `contents: read`, a fixed dedicated self-hosted runner label, a concurrency group, and a `github.ref == refs/heads/main` guard. It runs the Node contract tests and the local host-measurement script. It does **not** start Cardano, download/restore the database, connect to Preprod, submit transactions, or mutate ledger state. Its report is required to retain `restorePerformed: false`, `sourceAuthority: NOT_ESTABLISHED`, `hostOperatorIndependence: NOT_ESTABLISHED`, and `fullUtxoCompleteness: NOT_ESTABLISHED`.

A preflight PASS is only a capacity/evidence-presence result. Provider/physical-host ownership, source-vs-reference host identity, node-operator separation, third-party attester independence and out-of-band trust-anchor provenance still require independent human review. The script's boolean attestation fields are claims to review, not cryptographic remote attestation. Known container markers are a fail-closed heuristic, not proof that the runner is an independent physical host or VM.

Even after the workflow is promoted and a preflight passes, a separate restore experiment remains necessary. The current runbook excludes Mithril ancillary data, verifies the core immutable range, lets the independent Cardano node reconstruct/catch up from consensus peers, and only then captures a complete Whole-UTxO state at an exact common point. It retains the limitation that this is an independent computational reference, not a succinct non-membership proof for every absent UTxO.

### A.3 Why the existing PR is not a promotion vehicle

The current [PR #19](https://github.com/LiberoNuvola/Immortal-Protocol/pull/19) still carries the whole working branch: 813 changed files, 220,901 additions and 2,832 deletions; it is not mergeable. Its recorded base SHA `8c6873e1d50115659727c82c294426b9a946f1fa` is not the inspected current main SHA `b6abdff453ce45c8ba8fbf4de425ced9b7825f32`. The current compare reports `main...work/immortal-green-closure` as diverged (4,405 commits ahead, 13 behind).

Therefore:
- Do not merge PR #19 to obtain these four files.
- Do not put M1-B source/workflow files into docs-only PR #70.
- Do not dispatch the workflow based only on its Actions metadata or from the topic branch.
- Do not bypass main's existing review/promotion process or write directly to protected main.
- Do not create another branch or PR as an implicit consequence of this audit.

**Promotion disposition: BLOCKED BY THE EXISTING BRANCH/REVIEW BOUNDARY.** The minimal file manifest and dependency audit are ready, but no already-authorized narrow promotion vehicle exists under the current no-new-branch rule. The next valid action requires an explicit owner/coordination decision naming an existing approved promotion path or authorizing a bounded isolated promotion. The user-facing `vai` is not treated as that scoped branch authorization.

## B. PRE census — executable module contract draft (NON-NORMATIVE)

### B.1 What exists today and why it is test-only

The reviewed reducer `audit/cardano-integration/preSnapshotUtxoIndex.mjs`, blob `3f04bfe77cbee0f6374053a1b07a5c5244243b2c`, implements useful deterministic behavior:
- exact asset matching by 28-byte policy ID and asset name up to 32 bytes;
- exact integer quantity handling;
- TxIn deduplication and deterministic ordering;
- ledger-selected input/collateral handling, collateral-return output handling and per-block asset conservation;
- block parent/sequence checks and rollback to a retained ancestor;
- aggregation and a Merkle-sum root.

But it is deliberately not the production identity/module: `PRE_SNAPSHOT_MODULE_ID = immortal-pre-snapshot-test-v1`; `identityRule = raw-address-bytes-test-only-v1`; leaves are keyed by raw `addressHex`; the message is JSON serialization; and the fixture is the synthetic M1TEST asset. The replica conformance code explicitly says replica IDs are operator-supplied labels, not cryptographic evidence of independent Cardano nodes. Reusing these values or labels as production PRE authority would violate the code's own comments and the previous normative gap analysis.

### B.2 Proposed logical statement — fields are required, values remain owner-controlled

A custom module message must be one deterministic, domain-separated, versioned statement. The exact byte encoding and production IDs must be frozen with test vectors before signer implementation. At the logical level, it must bind:

| Group | Required fields | Why |
|---|---|---|
| Module and network | module ID, module version, encoding version, Cardano network/magic, genesis/configuration identity | Prevent cross-module, cross-network, genesis or encoding replay. |
| Ledger point | slot, block number, block hash, and the adopted snapshot-point/finality-rule identifier | All signers must attest the exact same immutable ledger point, not their local latest tip. |
| Asset | exact PRE policy ID and asset name | Prevent another token, token-name collision or synthetic test asset from standing in for PRE. |
| Proposal and governance | proposal ID, snapshot ID, voting-start instant, ruleset version and commitment | Bind the certificate to one proposal and frozen GOV rules. |
| Identity and eligibility | canonical entity-mapping version/commitment and eligibility/exclusion-rule version/commitment | Prevent silent changes in what counts as an entity or eligible balance. |
| Census result | total PRE quantity observed, eligible voting-weight total, excluded quantity/commitment, UTxO count, entity-leaf count | Make totals and exclusions explicit; do not silently discard unsupported holdings. |
| Commitment | Merkle-sum root, leaf-schema/domain version, canonical ordering rule | Allow voter membership/weight proofs against the exact aggregate. |

No production policy ID/name, entity identity, exclusions, snapshot time-to-slot rule, or finality/challenge interval is selected here. The following fields are a contract checklist, not a frozen ABI or serialized schema.

### B.3 Signer-local deterministic computation

Each conforming Mithril signer must independently derive the same statement from its own trusted Cardano node/ledger state:

1. Resolve the exact network and exact snapshot point under the adopted timestamp/slot/finality rule. A signer may not replace an unavailable or stale point with its current tip.
2. Obtain the complete ledger UTxO state at that exact point. A third-party indexer, Kupo projection, publisher, RPC response supplied by the aggregator, or caller-provided holder list may be used for diagnostics/transport only, never as the authoritative holder/balance input.
3. Select only the exact PRE policy/name pair. Decode quantities as non-negative exact integers; reject malformed values, unknown eras/encodings, duplicate TxIns, duplicate asset entries, inconsistent point/network and unsupported output forms.
4. Apply the owner-adopted entity mapping and eligibility rules. Aggregate all outputs belonging to one canonical entity before building leaves; split/merge UTxOs must not change its weight. A single entity must never be duplicated by address fragmentation.
5. Classify every PRE-bearing output as eligible or explicitly excluded under the adopted policy. Unknown or ambiguous ownership, unsupported script/programmable-token custody or an unclassified output must block the certificate rather than disappear from the denominator.
6. Sort canonical entity identifiers using the frozen byte-order rule, construct the domain-separated Merkle-sum tree, and verify that the sum of eligible leaves equals the eligible voting-weight total in the message.
7. Reconcile gross PRE quantity = eligible quantity + explicitly excluded quantity at the same point. A mismatch, incomplete local state or inability to reconstruct that point yields no message/no signature.
8. Return identical canonical message bytes on every conforming signer. The aggregator may relay/aggregate signatures; it may not provide or repair balances, entity IDs, the root or total.

The current M1-A reducer is a useful test harness for transaction replay, mint/burn, split/merge and rollback, but its `raw-address-bytes-test-only-v1` identity and same-runner replica labels cannot satisfy the production entity/independence contract.

### B.4 Snapshot-time selection is still a normative input

GOV-16/17/18 require the voting-start snapshot. A wall-clock instant is not itself a Cardano block point. Before implementation, the owner must ratify a deterministic mapping from the voting-start instant to one slot and one canonical block point, using the network's system start and era/slot history, and define when that point is final enough to certify.

The spec must distinguish:
- the voting-start timestamp;
- the slot boundary/cutoff derived from the network time model;
- the selected block hash/number/slot at or before that cutoff;
- the finality/depth/challenge condition under which that point becomes certifiable.

Do not use “latest tip when each signer queries”, and do not let an aggregator select the block. The candidate rule (for owner review only) is to calculate one cutoff slot from the canonical network time model, select one canonical block at/before that cutoff, then wait the adopted finality/challenge condition before signers certify that **same** point. Whether this precise cutoff interpretation preserves the existing normative meaning of “at voting start” is an owner decision, not a default introduced here. Reorg/rollback before finalization must invalidate the candidate and cause a fresh deterministic selection only if the normative rule explicitly permits it; after the snapshot is frozen it must never be silently replaced.

### B.5 Canonical entity and custody classification — explicit unresolved matrix

| Ledger output form | Required behavior before certification | Normative choice still open |
|---|---|---|
| Key payment credential with stake credential | Aggregate across all addresses/UTxOs under the adopted canonical identity | Whether stake credential alone or a credential bundle defines one entity. |
| Enterprise address / no stake credential | Do not merge by guess; require the adopted fallback identity rule | Whether payment credential is an entity or the output is unsupported/ineligible. |
| Script payment credential | Do not infer beneficial ownership from a script hash or address | Whether script-controlled PRE is one script entity, an explicit exclusion, or supported through a separate authenticated ownership model. |
| Same credential spread across multiple addresses | Aggregate once under the frozen identity | Which credential components define equivalence. |
| Multiple different credentials allegedly controlled by one person | Do not heuristically link them | No identity-linking rule is currently adopted. |
| Treasury / LP / exchange / protocol addresses | Apply only a frozen, versioned exclusion rule and report the excluded amount | Exact list/perimeter and proof that exclusions cannot be caller-injected. |
| Unknown era, malformed output or unknown script custody | Fail closed; do not omit from gross total | No silent “best effort” fallback is allowed. |

The on-chain vote must prove control of the same credential/entity represented by the leaf, not merely present a leaf proof. How an adopted stake-credential identity is authorized in a Cardano transaction must be specified and tested separately from payment-key identity. Script-controlled identities require their own explicit rule; they cannot be silently treated as a single human voter. No choice may change the frozen linear PRE weight or direct, non-recursive, weight-conserving delegation semantics.

### B.6 Merkle-sum and certificate semantics — important completeness limitation

A Merkle-sum tree gives membership and sum consistency for the leaves actually committed. It does **not**, by itself, prove that no PRE holder/UTxO was omitted from those leaves. In this candidate architecture, the completeness claim comes from the custom module's deterministic full-ledger traversal by each signer plus the adopted Mithril stake-weighted threshold and the correctness/consistent deployment of that module.

A recursive Mithril proof would establish the validity of the relevant certificate chain and its signed message under the required Genesis/circuit-key roots. It does not magically prove that the custom module executed the full UTxO enumeration correctly, nor does it replace signer-local ledger reconstruction. A common bug in the module can lead all conforming signers to certify the same wrong census. State the trust model accurately: Cardano consensus-backed signer inputs + a stake-weighted Mithril threshold + custom-module correctness + on-chain verifier correctness, not assumption-free completeness.

The current official Mithril documentation states that custom modules require significant engineering and full deployment on the signers (the majority of registered SPOs), aggregators and clients ([certification framework](https://mithril.network/doc/mithril/advanced/mithril-certification/)). Standard Cardano DB certification signs immutable-file hashes; the last immutable file, ledger state and volatile are not in the signed message ([Cardano node DB](https://mithril.network/doc/mithril/advanced/mithril-certification/cardano-node-database/)). Standard blocks/transactions certification is membership evidence, not a complete PRE balance census. Recursive SNARK remains documented as unstable ([recursive SNARK](https://mithril.network/doc/mithril/advanced/mithril-protocol/aggregation/recursive-snark/)). Since 2026-12-14, Mithril publishes a dual Genesis verification key: Ed25519 remains the current client-verification key, while the Schnorr half is intended for SNARK-circuit verification when the SNARK feature is activated ([dual Genesis keys](https://mithril.network/doc/dev-blog/2026/12/14/dual-genesis-keys/)). The required key/circuit registry, era activation and network profile must be pinned for the actual target network; a Preview success is not a Preprod/Mainnet deployment qualification.

### B.7 Cardano governance consumption — two separate on-chain states

A successful custom certificate is only the snapshot input. It must not be conflated with the canonical adopted application configuration required by Factory.

The governance path still needs two separate state machines:

1. **Frozen proposal snapshot state:** one-time transition binds proposal ID, snapshot ID, exact Cardano point, PRE policy/name, identity/eligibility versions, root, eligible total, module/certificate identity and GOV ruleset commitment. The transition must be non-replayable and cannot be replaced after voting begins.
2. **Canonical adopted application-config state:** only after the existing GOV-16/17/18 decision, finality/challenge, adoption, conformance and canonicalization transitions are valid may the canonical config commitment/version advance. Factory reads the current authenticated config and independently checks the next-round transition. Snapshot finalization alone is not application-config adoption.

Existing `Governance.hs` remains a pure Haskell reference model with `EntityId = Integer`; `GovernanceAuthorization.authorizationValid` checks event/actor class pairing rather than Cardano credential signatures; `evidenceValid` checks non-empty reference strings, not evidence authenticity. The current event schema vocabulary also remains short of the full Phase-2 event identity set as previously recorded. None of these become a ledger governance validator simply because the PRE certificate is verified. Implementation must follow the project's selected Aiken V3 path; this section does not reopen Haskell/Plutus V2 as a substitute on-chain governance implementation.

### B.8 M1/M2 acceptance matrix

| Gate | Minimum positive evidence | Mandatory negative twins | Current state |
|---|---|---|---|
| M1-A test reducer | Deterministic complete test-ledger replay, exact point, mint/burn, collateral and rollback | Missing holder, duplicate TxIn, truncated block, wrong point, fork rollback, malformed quantity | PRIVATE TEST PROTOTYPE; raw-address identity only |
| M1-B independent reconstruction | Distinct external host/operator, independently pinned Mithril trust key, verified core immutable range, consensus catch-up and full Whole-UTxO comparison at same point | Host/operator alias, wrong genesis key, wrong network, incomplete immutable range, copied ledger state, omitted UTxO, truncated response, duplicate TxIn, false quantity, fork/point mismatch | PREFLIGHT NOT RUN; RESTORE NOT RUN |
| M1-C custom module | Same canonical production-like message independently computed by separate signer nodes and real custom-module certificate | Wrong module/version, missing/duplicate/split holder, wrong asset, entity split, unclassified script, wrong total/root, signer disagreement, stale/replayed snapshot | NOT IMPLEMENTED / NOT DEPLOYED |
| M2-A Mithril proof | Official client verifies exact certificate/proof chain, dual Genesis/circuit-key registry as applicable and exact public message | Wrong genesis, unknown/revoked key, wrong circuit, altered public input/message, unsupported era/protocol, invalid recursive proof | BOUNDED M2-A0 Preview transaction-inclusion vector PASS only |
| M2-B Cardano verifier | Aiken V3 verifier accepts the real custom PRE certificate and binds all message fields; actual target-network CEK CPU/memory and transaction-size results | Every M2-A negative plus wrong proposal/asset/point/ruleset, replay, duplicate freeze, mutated total/root, unauthorized voter credential | NOT IMPLEMENTED / NOT BENCHMARKED |
| G1 governance/config | Ledger validates GOV lifecycle and one authenticated adopted config state consumed by Factory | Forged/duplicate vote, delegation double count, early/late event, invalid challenge, adoption without finality/conformance, stale config | NOT IMPLEMENTED ON CARDANO |

The current Cardano transaction ceiling (16,384 bytes) remains a hard budget. The recursive proof's documented approximate size (~13 KB) leaves little room for datum/redeemer/public inputs/witnesses if carried directly. A reference-input/data arrangement may change the serialized envelope but must be measured end-to-end; it is not a size exemption. CPU/memory and transaction size must be measured on the exact candidate Aiken V3 validator and target network parameters. No estimate or test-only Rust/Mithril client result may be promoted to a Plutus/Aiken PASS.

## C. Operational disposition after this audit

1. **M1-B promotion:** four-file manifest is ready; promotion remains blocked because current main lacks the files, PR #19 is an unmergeable 813-file aggregate, PR #70 is docs-only, and no existing narrow approved source-promotion path was identified. No branch or main write was made.
2. **M1-B execution:** no external host/operator or third-party attestation was supplied; no host/provider was selected or provisioned; no preflight, restore or Preprod state query was run.
3. **M1-C/M2 design:** the PRE census module contract is now decomposed into deterministic message fields, signer computation, identity policy, completeness boundary, certificate verification and GOV consumers. Normative decisions remain unresolved; this is not implementation-ready.
4. **G2/B3:** separate workstream remains unchanged and is not modified by the M1/G1 work.
5. **Issue #49:** remains P0 / OPEN / IMPLEMENTATION BLOCKED. No validator, datum/redeemer ABI, Factory, production PRE asset, governance rules, workflow, host, wallet, deployment or ledger state was changed.



### 10.23 M1-B preflight code audit — evidence-binding gaps before operational PASS (2026-12-26)

**Reviewed code SHAs:** `m1bIndependentHostPreflight.mjs` `06b1f15e7f449c9d9b6e2fe8431e7f7e63ccf865`; `m1bIndependentHostPreflight.test.mjs` `f05c5fa20635a399909f003a3c089a5daacb8118`; workflow `0d6c530fc9d5feb1a322853cd34c5244adb4da65`. **M1-A reviewed SHAs:** Whole-UTxO bootstrap `1d02f6d02f6ac5121ffec5428fc47f4e8b778fc6`, live runner `d4ea7d7da7b4f42f4333a77046dcca4fef82d54a`, PRE index `3f04bfe77cbee0f6374053a1b07a5c5244243b2c`, Kupo HTTP comparator `2fa72b88af75abf72ad40b25fe1b2d22316c288c`.

**Classification:** read-only code review. These are preflight evidence-quality gaps, not evidence that an authority promotion occurred. No code, workflow, branch, environment or ledger was changed.

## A. M1-B — findings

### M1B-AUD-01 — Genesis VKey digest is normalized, not raw-byte pinned

- Source: `collectM1BIndependentHostPreflight` reads the key with `readFileSync(..., 'utf8').trim()`, then hashes `Buffer.from(keyText, 'utf8')`.
- Runbook §3.1/§5.1 requires the exact raw UTF-8 file bytes to match the separately approved out-of-band digest.
- Consequence: leading/trailing whitespace is discarded before comparison. A file with changed raw bytes but the same trimmed text can satisfy the pin. This is narrower than the exact-byte claim and weakens artifact identity.
- Required correction before relying on this check: hash the original `Buffer` unchanged; parse/normalize a separate copy only for the Mithril client if its input format requires it. Record both raw digest and parsed-key validation result.
- Required tests: original approved bytes PASS; appended newline, prepended whitespace, trailing spaces, changed byte and malformed key all FAIL the raw digest or parser check.

**Disposition: BLOCKER for exact trust-anchor byte-identity claim.**

### M1B-AUD-02 — approved Debian package is not bound to the executable invoked

- Source: the collector hashes the externally supplied `.deb` against the pinned package digest, then separately resolves `mithril-client` from `PATH`, executes `--version` and records that executable's SHA-256.
- No source check proves the resolved executable is owned by the verified package, that its path is the installed package's declared binary, or that its bytes correspond to the package payload. The current unit tests check the version string and package digest independently; they do not construct a mismatched package/binary case.
- Consequence: a different executable reporting the expected version can be observed alongside a valid but unrelated retained `.deb`. The output records both hashes but does not bind them.
- Required correction before relying on the phrase “pinned release binary”: verify package installation/ownership and binary path, or extract the verified `.deb` and compare the expected executable payload hash to the invoked binary. Record package identity, version, path and binary digest in one binding result.
- Required tests: exact package+binary PASS; wrong package digest FAIL; PATH shadow executable FAIL; unowned executable FAIL; modified installed binary FAIL.

**Disposition: BLOCKER for executable provenance claim; current code proves pinned package presence plus matching CLI version, not package-to-binary identity.**

### M1B-AUD-03 — attestation age and clock bounds are not enforced

- Source: `validateAttestation` requires `issuedAt` to be parseable by `Date.parse`, but does not reject stale attestations, future timestamps or excessive clock skew.
- Consequence: an old host/operator attestation can still produce a preflight result whose label says evidence is present. The later human review is documented, but freshness is not machine-checked or surfaced as a review item.
- Required correction: define an owner-approved maximum attestation age and tolerated future clock skew; until those values are ratified, report `ATTESTATION_FRESHNESS_REVIEW_REQUIRED` rather than implying freshness.
- Required tests: fresh timestamp accepted; older than policy rejected/flagged; future timestamp beyond skew rejected/flagged; unparseable value rejected.

**Disposition: REVIEW/BLOCKER until a freshness policy is adopted.** No arbitrary duration is selected by Agent B.

### M1B-AUD-04 — “dedicated restore filesystem” is not distinguished from a directory on the checkout volume

- Source: the collector confirms that the restore path is a real directory outside the checkout and calls `statfs` on it to measure available bytes.
- It does not record the mount source/device or establish that this directory is on the dedicated restore filesystem described by the runbook. A sibling path on the same filesystem can meet the free-space threshold.
- Consequence: the capacity measurement is accurate for the path's backing filesystem, but the additional “dedicated restore filesystem” assertion is not qualified.
- Required correction: either narrow the requirement/documentation to “free capacity on the actual directory backing filesystem” or collect mount/device identity and verify the approved restore volume. The latter requires a host-specific mount policy, not an invented path.
- Required tests: directory on approved restore mount PASS; directory on checkout/root mount FAIL when dedicated-volume mode is selected; bind mount/symlink/non-directory cases fail closed.

**Disposition: REVIEW; does not invalidate free-byte measurement, but the dedicated-volume claim is unverified.**

### A.5 Manual evidence remains deliberately unverified by the preflight

The following are not defects if kept as manual review, but must never be described as machine-proven:
- Attestation identity separation is based on strings supplied in the JSON; no hardware/provider signature or independent control-plane API is verified.
- Evidence URLs are required to be HTTPS strings; the collector does not fetch, validate ownership, or authenticate their contents.
- Container detection is a known-marker heuristic, not remote attestation.
- A self-hosted runner label and `RUNNER_ENVIRONMENT=self-hosted` do not prove physical-host or provider-account independence.

The preflight's intended report already retains `hostOperatorIndependence: NOT_ESTABLISHED` and `sourceAuthority: NOT_ESTABLISHED`. Preserve these values even after the above hardening.

## B. M1-A — exact Whole-UTxO / reducer boundary rechecked

The current source is internally consistent with its declared candidate-only qualification, but the following limits are material:
1. `preSnapshotWholeUtxoBootstrap.mjs` hashes a canonicalized, decoded JSON Whole-UTxO set; it records `rawWireBytesAvailable: false`. It therefore does not preserve the original WebSocket response/framing bytes.
2. `preSnapshotWholeUtxoLive.mjs` compares the two private-devnet whole-response counts/digests and each replica's PRE projection against its own Kupo endpoint. Kupo parity is for the target-asset index, not for the entire ledger UTxO set.
3. `preSnapshotReplicaConformance.mjs` states that replica IDs are operator-supplied labels, not cryptographic proof of separate nodes. Process/socket provenance is explicitly `VERIFIED_WITHIN_SAME_RUNNER_KERNEL`; runner/host/operator independence remains NOT_ESTABLISHED.
4. `preSnapshotUtxoIndex.mjs` uses `raw-address-bytes-test-only-v1` and module `immortal-pre-snapshot-test-v1`; it is not the canonical PRE governance entity model. The M1A source and docs do not claim otherwise.

**M1-A therefore remains a deterministic private-devnet test reducer plus dual-response parity evidence, not an authoritative or cryptographically complete PRE census.** The M1-B independent reconstruction remains necessary; even it will be an independent consensus-backed computational reference rather than a succinct proof of non-membership for all absent outputs.

## C. Execution order / no promotion

Before dispatching M1-B:
1. Correct or explicitly disposition M1B-AUD-01 and M1B-AUD-02.
2. Ratify a freshness policy for M1B-AUD-03; enforce or visibly require manual review.
3. Decide whether a dedicated physical/mounted volume is required and qualify it or narrow the claim (M1B-AUD-04).
4. Have an independent reviewer verify host/operator identity and all out-of-band trust-anchor sources.
5. Promote the four-file workflow package only through an already approved repository path; the current main tree still lacks the files, PR #19 remains an unmergeable aggregate, and PR #70 remains docs-only.

No source patch is authorized by this audit. **M1-B remains PREFLIGHT NOT RUN / RESTORE NOT RUN / SOURCE AUTHORITY NOT ESTABLISHED. Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED.**


### 10.24 M1-B bounded patch specification — code changes staged as review contract only (2026-12-26)

**Status:** patch design ready for a scoped source handoff; **not applied**. This section does not authorize edits to the four M1-B files or any workflow, does not create a branch, and does not change Issue #49 source/ABI/deployment state. Required code targets are the existing working-branch files identified in §10.22; no fifth production dependency is introduced.

## A. Exact proposed source changes

| Priority | Existing file | Proposed change | Evidence/test required | Authorization boundary |
|---|---|---|---|---|
| P0 | `audit/cardano-integration/m1bIndependentHostPreflight.mjs` | Read the Genesis VKey as a `Buffer`; compute SHA-256 on the untouched raw bytes. Do not trim, normalize line endings or decode/re-encode before hashing. If parsing is required, parse a separate copy after the raw digest is recorded. Pass the original file path to Mithril only after the raw digest matches the separately approved digest. | Raw approved artifact PASS; added newline, leading/trailing whitespace, changed byte and malformed key all fail raw digest/parser validation. The report records both raw digest and parsed-key validation result. | Mechanical correction backed by runbook §3.1/§5.1; may be implemented only with a precise M1-B path/HEAD handoff. |
| P0 | `audit/cardano-integration/m1bIndependentHostPreflight.mjs` | Bind the verified `.deb` to the exact executable invoked. Preferred design: extract the already digest-verified package into a private temporary directory; resolve the package-declared Mithril executable from its manifest; run `--version` and hash that extracted executable directly, instead of resolving an arbitrary PATH executable. If the installed host binary must be used, require a byte-for-byte match against the corresponding executable payload extracted from that verified package, plus package ownership/path evidence. Record package digest, payload path and executable digest as one provenance tuple. | Verified archive + exact extracted executable PASS; PATH-shadow executable, unrelated installed binary, package version mismatch, modified payload and missing package executable all fail. Keep the existing binary hash in evidence. | Mechanical provenance binding. The package path is now source-confirmed: release asset `mithril-client-cli_0.14.5+bf2724d-1_amd64.deb` on tag `2650.0` has SHA-256 `d2235cfcb7fa349ded7f33fafa26edf21b3ef735e7f359d87da63e8633424133`; the exact tag dereferences to source commit `bf2724d8e4f000b01814c84dbceb0ab25dca714c`, whose `mithril-client-cli/Cargo.toml` declares `[[bin]] name = "mithril-client"` and Debian asset mapping `target/release/mithril-client` → `usr/bin/` mode `755`. Therefore the expected extracted path is `usr/bin/mithril-client`. The implementation should extract the digest-verified `.deb` to a private temporary directory and invoke/hash that exact file, not PATH; if extraction or the path is unavailable, fail closed. Sources: [official 2650.0 release](https://github.com/IntersectMBO/mithril/releases/tag/2650.0), [pinned packaging manifest](https://github.com/IntersectMBO/mithril/blob/bf2724d8e4f000b01814c84dbceb0ab25dca714c/mithril-client-cli/Cargo.toml). |
| P0 | `audit/cardano-integration/m1bIndependentHostPreflight.mjs` | Check effective UID for the non-root boundary using `process.geteuid()` (where available), not only real UID via `process.getuid()`. Keep a deliberate non-root check before filesystem and process inspection. | Real UID non-root + effective UID root must fail; both non-root may proceed; unsupported platform/API fails closed. Attestation-file ownership rule must be stated as real/effective owner explicitly. | Mechanical OS-boundary correction. |
| P1 / owner policy | `m1bIndependentHostPreflight.mjs`, its test file and host-attestation schema/runbook | Add explicit attestation freshness evaluation. Required policy inputs are maximum age and allowed future clock skew, preferably in a versioned approved profile rather than untrusted workflow inputs. Until owner ratifies those values, do not claim “fresh”; return a visible `MANUAL_REVIEW_REQUIRED`/policy-missing state and keep source authority NOT_ESTABLISHED. After ratification, reject timestamps beyond future skew and older than max age. | Fresh, exactly-on-boundary, expired, future-within-skew, future-outside-skew, malformed and timezone-offset vectors. Record current clock source and both policy values in report. | **Do not implement final TTL/skew values until owner approves them.** Agent B must not invent a 24-hour/7-day/etc. lifetime. |
| P1 / owner policy | `m1bIndependentHostPreflight.mjs`, its test file and host-attestation schema/runbook | Decide whether “dedicated restore filesystem” means only sufficient free capacity on the backing filesystem, or a separately approved mounted volume. If distinct volume is required, collect canonical mount/device identity and compare with a separately approved expected identity in the host evidence; reject checkout/root filesystem, symlink, unexpected bind/mount source and mismatch. If distinct volume is not required, narrow the requirement and report wording instead of implying dedication. | Approved mount PASS; checkout/root volume FAIL in distinct-volume mode; symlink, bind-mount alias, missing identity and unexpected device fail. In capacity-only mode, test the actual backing filesystem and state the narrower claim. | **Owner must choose the storage policy first.** Do not invent a mount UUID or a cloud provider-specific rule. |

### A.1 Suggested collector shape — pseudocode, not a source patch

```js
const keyBytes = readFileSync(keyFile.resolved); // Buffer; immutable raw evidence
const genesisVkeyRawSha256 = sha256(keyBytes);
if (genesisVkeyRawSha256 !== approvedRawDigest) {
  fail('M1B_PREFLIGHT_GENESIS_VKEY_RAW_DIGEST_MISMATCH');
}
// Any parser receives a separate value; never replace the bytes being hashed.
const keyTextForValidation = keyBytes.toString('utf8');
validateGenesisVkeyText(keyTextForValidation);
```

The exact validator must match the pinned official Mithril Genesis Verification Key format. Do not assume trimming is harmless or alter the key file before the official client consumes it.

### A.2 Executable provenance acceptance contract

A PASS must bind all of the following into one report object:
- SHA-256 of the retained `.deb` bytes equals the out-of-band approved digest;
- executable path is an exact package payload path from that archive;
- invoked executable bytes are identical to the archive payload bytes;
- observed `--version` is the approved release version;
- report records package version/architecture, payload-relative path, extracted executable hash and the executable actually invoked.

If archive extraction cannot be performed, the check must return BLOCKED/MANUAL_REVIEW_REQUIRED; it must not fall back to “same version string from PATH”. For the pinned 2650.0 package, the source manifest confirms the exact path inside the Debian archive as `usr/bin/mithril-client`; after digest verification, extract with the host's Debian package tooling into a private temporary directory, verify the extracted file exists and is executable, hash it, and execute that exact path for `--version`. Record the extractor identity/version and extracted executable digest. The extracted file itself is the payload whose package membership is covered by the pinned `.deb` digest.

## B. Acceptance tests before any M1-B preflight run

| Test ID | Fixture / mutation | Expected |
|---|---|---|
| M1B-PATCH-01 | Pinned VKey exact original bytes | PASS raw digest |
| M1B-PATCH-02 | Append newline / prepend whitespace / change line ending | FAIL raw digest |
| M1B-PATCH-03 | Valid digest but malformed key syntax | FAIL key parser |
| M1B-PATCH-04 | Pinned `.deb`, executable extracted from same package | PASS package↔binary binding |
| M1B-PATCH-05 | Pinned `.deb`, same-version executable from another path | FAIL |
| M1B-PATCH-06 | Pinned `.deb`, modified extracted/installed executable | FAIL |
| M1B-PATCH-07 | Executable shadowed earlier in PATH | Must not be invoked; FAIL if it is |
| M1B-PATCH-08 | Real UID non-root, effective UID root | FAIL |
| M1B-PATCH-09 | Fresh/stale/future attestation values under an owner-approved policy | Enforce exact freshness and skew boundaries |
| M1B-PATCH-10 | No owner-approved freshness policy | Visible policy-missing/manual-review; never imply freshness |
| M1B-PATCH-11 | Restore directory on expected approved mount | PASS if distinct-volume policy adopted |
| M1B-PATCH-12 | Restore directory on checkout/root volume or unexpected mount | FAIL if distinct-volume policy adopted |
| M1B-PATCH-13 | Capacity-only policy selected | Report backing filesystem capacity without saying “dedicated volume” |

The existing tests already cover OS/architecture, non-root real UID, CPU/RAM/disk floors, version strings, package/VKey digest comparison, attestation string distinctions, container marker, and workflow main-branch guard. The new tests must be additional and must not weaken those assertions.

## C. Workflow and evidence changes

The workflow remains `workflow_dispatch` only, on the dedicated self-hosted runner, guarded to `refs/heads/main`, with `contents: read`. The bounded patch must not add:
- a push or pull-request trigger;
- automatic restore, Cardano node startup, external RPC calls or Preprod queries;
- secrets/credentials for a third-party host beyond the already approved local files;
- artifacts containing host/operator identity values or private attestation contents;
- a success label implying source authority, host independence or Whole-UTxO completeness.

The non-identifying report may include raw VKey digest, package digest, executable digest and version because these bind public software/trust-anchor artifacts; it must not upload the VKey file itself or the attestation JSON. Source authority, host/operator independence, full DB restore, reconstructed ledger state and complete UTxO source must continue to be explicitly NOT_ESTABLISHED after a preflight PASS.

## D. Source handoff gate

Before applying this bounded patch to existing M1-B source paths, the authorized handoff must identify:
1. exact target branch (existing branch only) and starting HEAD;
2. exact allowed paths (at minimum `m1bIndependentHostPreflight.mjs` and its test file; the runbook/workflow only if their specific text must change);
3. confirmation from coordination that the single writer is paused and no concurrent writer owns those paths;
4. the approved freshness and storage policies or explicit disposition that those items remain manual;
5. the pinned Debian package metadata/path needed for executable-payload binding.

Until then, the current source remains unchanged and this section is the prepared patch contract. No generic continuation request substitutes for those handoff fields.

**Disposition:** P0 raw VKey byte identity and package↔executable binding are ready for a narrow source review once a scoped handoff exists; effective-UID check is a straightforward additional hardening item; freshness and dedicated-volume behavior await owner policy. M1-B remains **NOT RUN / RESTORE NOT RUN / SOURCE AUTHORITY NOT ESTABLISHED**. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


---

### 10.25 G1 source audit — PRE representation, exact snapshot point and proof chain (2026-12-26)

**Classification:** read-only cross-source audit of the frozen governance baseline, current chain-neutral implementation, M1-A/M1-B/M2 evidence and current official Mithril/Ogmios documentation. This section adds no governance rule, does not select a PRE asset, credential mapping, exclusion list, finality depth, proof system activation or deployment network, and grants no implementation/promotion authority.

#### A. Normative representation and Cardano identity are different layers

The frozen governance record adopts permissionless ledger-entity representation and explicitly rejects an implicit one-human/one-vote or permissionless Sybil-resistance claim. It also freezes linear PRE weight and direct, non-recursive, weight-conserving delegation. The relevant decision record is GOV-13, particularly its representation rule and REP-02/REP-07 acceptance cases: [GOV-13 — Representation + Sybil Decision Closure](https://app.notion.com/p/3dfc4454d6d5811b8770da77b93b1cb4).

That closes the *class of representation model*; it does not yet give the Cardano adapter a complete byte-level definition of `EntityId` or the transaction witness that proves control of that entity. The current Haskell reference still declares `EntityId = Integer`, and `Snapshot` accepts a caller-supplied list of integer/weight pairs. `snapshotValid` checks non-negative timestamp, positive supplied weights and distinct supplied IDs; it does not derive IDs or balances from Cardano state.

GOV-13 and GOV-14 already constrain the representation's cardinality more strongly than the generic phrase “ledger entity” suggests. GOV-13 REP-02 says that when one holder controls N addresses, all eligible addresses remain valid representations. GOV-14 VOTE-02 tests splitting one balance across N addresses and requires total weight to remain P; VOTE-03 requires aggregation to preserve the sum of balances. Read together, these acceptance rules mean that **distinct eligible addresses must not be collapsed into one governance entity merely because they share a payment key, stake credential, custodian or inferred controller**. This is a source-derived interpretation of the frozen acceptance tests, not a new identity policy.

What remains open is the exact Cardano byte-level encoding of that address-level entity as EntityId, plus the proof that a submitted vote/delegation is authorized for the exact full address. Using canonical raw address bytes is a natural adapter candidate, but it is not yet a frozen serialization/ABI. Bech32 text must not be casually treated as the consensus identity: Cardano addresses encode a header/network discriminator, a payment credential and an optional delegation credential. The payment credential defines the spending condition; the delegation credential controls stake delegation and reward withdrawal. Different payment addresses can share a stake credential and be publicly linked, but GOV-13 REP-02 does not permit that link to become an implicit aggregation rule ([Cardano address structure and credential semantics](https://developers.cardano.org/docs/developers/curriculum/fundamentals/core-concepts/addresses/)).

The adapter must therefore keep two questions separate:
- **Representation key:** the distinct full address, in a network-bound canonical byte encoding, without collapsing addresses by shared credential.
- **Authorization witness:** evidence that the transaction actor is entitled to act for that exact address-level representation, or for it through a valid, pre-snapshot delegation.

Cardano payment credentials may be verification-key hashes or script hashes. A key-controlled payment credential can be tied to a transaction witness; a script-controlled payment credential requires its script condition to be executed. A stake credential is not a substitute for payment authority: it controls delegation/reward withdrawal, not spending of the payment address. Enterprise addresses still have a payment credential but no stake credential; script addresses may use script credentials in either relevant credential position. These distinctions are explicit in the Cardano developer documentation ([address credential roles](https://developers.cardano.org/docs/developers/curriculum/fundamentals/core-concepts/addresses/), [transaction-level key/script authorization example](https://developers.cardano.org/docs/developers/onboarding/lectures/advanced/design-patterns/transaction-level-validation/)).

Do not silently substitute stake-credential aggregation for the address-level representation, infer common beneficial ownership, add KYC/personhood, exclude script addresses or protocol/treasury/LP/exchange addresses by an off-chain list, or claim Sybil resistance. Any eligibility exclusion must be a versioned canonical rule whose amount is committed and reconciled; it cannot be selected by the census submitter. Script-address voter authorization remains a specific unresolved implementation/design boundary, not permission to omit those balances.

#### B. Snapshot time must resolve to one ledger point

GOV-16/17/18 require the voting snapshot at voting start. A wall-clock timestamp is not itself a Cardano ledger point. The adapter contract must deterministically bind:
1. the canonical voting-start timestamp and governance ruleset;
2. the Cardano network identity, genesis/configuration fingerprint and slot-time model;
3. the exact cutoff slot derived from that time model;
4. one block hash/number/slot at or before the cutoff;
5. the finality/depth/challenge condition under which that exact point may be certified.

Every signer and verifier must use the same point. “Latest tip when this signer queries” and aggregator-selected points are invalid. The previously documented candidate of selecting the canonical block at/before a derived cutoff slot and certifying only after the adopted finality condition remains a design candidate; it is not an implicit default. Rollback or point disagreement must prevent certification, not silently replace a snapshot already frozen for voting.

#### C. What the current M1-A experiment actually establishes

The current Ogmios interface exposes `queryLedgerState/utxo` as the UTxO query and supports an unfiltered whole-UTxO query when no address/output-reference filter is supplied ([Ogmios ledger-state query documentation](https://ogmios.dev/mini-protocols/local-state-query/), [query schema](https://ogmios.dev/typescript/api/interfaces/_cardano_ogmios_schema.QueryLedgerStateUtxo.html)). The M1-A adapter explicitly acquires a fixed chain point, performs `queryLedgerState/utxo` with an empty filter, checks that the acquired point has not changed, and deterministically hashes the decoded result.

Run #36's PASS is therefore useful evidence that the existing whole-UTxO acquisition and reducer can be exercised against two live Cardano/Ogmios processes and reconciled at one point in the private test environment. Its boundary remains exactly as recorded:
- both node/Ogmios processes ran on one ephemeral GitHub runner; process/socket binding was established within that runner, not independent host/operator control;
- Kupo parity covers the target-asset PRE projection, not an independent full-set ledger census;
- the report hashes a canonicalized decoded JSON set; original WebSocket wire bytes were not retained;
- the reducer uses synthetic `M1TEST`, `immortal-pre-snapshot-test-v1` and `raw-address-bytes-test-only-v1`; it is not the production PRE identity/census module;
- authority, operator independence and production completeness remain NOT_ESTABLISHED.

Accordingly, M1-A is a **private-devnet acquisition/reducer prototype**, not a production PRE snapshot or source-authority proof. The distinction between a complete response returned by one node and an independently authenticated complete PRE electorate remains mandatory.

#### D. M1-B is still an operational prerequisite, not the governance trust root

The independent Preprod host workflow, its collector, tests and runbook remain absent from the inspected curated `main` tree and present only on `work/immortal-green-closure`. The current record still has no qualifying external host/operator attestation, no independent full-node restore/catch-up and no Preprod full-UTxO reconstruction. The workflow's manual `main` guard prevents dispatching it from the topic branch; PR #19 is not a narrow promotion vehicle and PR #70 remains documentation-only. Do not copy the M1-B files into PR #70 or create a new branch/PR as an implicit promotion route.

The M1-B preflight itself also remains a preflight only. Its documented source audit found raw Genesis VKey hashing, package-to-executable binding, attestation freshness and dedicated-volume semantics still require correction/review. The official Mithril 2650.0 package payload path was subsequently source-confirmed as `usr/bin/mithril-client`, but that documentation update is not a patch to the collector. No host/provider is assumed to exist.

Even a successful independent restore would provide an independent computational comparison at an exact point; it would not itself be a succinct on-chain proof of non-membership for every absent UTxO. It is a necessary evidence step for validating the reconstruction path, not a replacement for the G1 certificate/verifier boundary.

#### E. M1-C/M2 remain the selected research route, with an explicit trust model

No standard Mithril artifact presently supplies the required PRE holder/entity balance census. A custom PRE certification module is required: each participating signer computes the same deterministic snapshot message from its own Cardano node state, and the Mithril threshold certifies that message. Mithril's current certification documentation confirms that custom modules require significant engineering and deployment across the majority of registered SPO signers, aggregators and clients ([Mithril certification framework](https://mithril.network/doc/mithril/advanced/mithril-certification/)).

The custom message must bind at minimum: module/encoding version; Cardano network and genesis identity; exact block point; PRE policy ID and asset name; proposal/snapshot ID and voting-start/ruleset; entity-mapping and eligibility-rule versions; gross, eligible and explicitly excluded quantities; UTxO/entity leaf counts; canonical Merkle-sum root and ordering/domain. Each signer must derive—not receive—the full UTxO set, aggregate at the adopted entity key, classify every PRE-bearing output, reconcile gross = eligible + excluded, and withhold its signature on any ambiguity, unsupported output, point mismatch or disagreement.

A Merkle-sum root proves membership and arithmetic consistency for the leaves actually committed. It does **not** prove by itself that no holder was omitted. The completeness claim depends on independent signer-local full-ledger traversal, the Mithril stake-weighted threshold, correct and uniform deployment of the custom module, and the verifier's correct binding of all public inputs. A common-mode bug in the same module can still produce a commonly wrong census; code review, reproducible deployment and adversarial full-set comparison remain required.

The 22 December M2-A0 PASS is limited to the official client verifying one real Preview transaction-inclusion proof. It is not a PRE custom-module certificate, full UTxO census, non-membership proof, Plutus verifier or Preprod/Mainnet qualification.

**Current Mithril status rechecked 26 December 2026:** distribution 2650.0 was released on 14 December and deployed to the release-Preprod aggregator; its SNARK proof systems are enabled by default in nodes/clients/libraries but explicitly marked unstable ([2650 release notes](https://mithril.network/doc/dev-blog/2026/12/14/distribution-2650/)). The recursive SNARK documentation still labels that aggregation flavor unstable, although one recursive aggregate can attest to the certificate chain back to genesis ([recursive SNARK status](https://mithril.network/doc/next/mithril/advanced/mithril-protocol/aggregation/recursive-snark/)). The dual Genesis verification key now publishes Ed25519 for current client verification and a Schnorr-friendly key for SNARK circuits; the release notes say the dual key becomes required when a network activates SNARK certificates ([dual Genesis keys, 14 December 2026](https://mithril.network/doc/dev-blog/2026/12/14/dual-genesis-keys/)). The repository's Preprod client test does not qualify an Aiken/Plutus verifier.

M2-B therefore remains unimplemented/unbenchmarked: the exact proof relation, genesis/circuit-key registry, public-input ABI, Aiken V3 implementation, target-network protocol parameters, CEK CPU/memory, reference-data layout and complete 16,384-byte transaction envelope must be measured on the same candidate SHA. An off-chain client PASS cannot be promoted into Factory authority.

#### F. Snapshot authentication and adopted configuration are separate on-chain states

G1 requires two distinct authenticated state machines:

1. **Frozen proposal SnapshotState:** one-time, non-replayable commitment to the proposal/snapshot ID, exact Cardano point, PRE asset, entity/eligibility versions, Merkle-sum root, eligible total, module/certificate identity and frozen GOV ruleset.
2. **Canonical adopted application-config state:** versioned configuration advances only after the applicable GOV-16/17/18 decision, finalization/challenge, adoption, conformance and canonicalization lifecycle. It must bind the current PRE-RICH application rules and progression/skip/target-selection configuration consumed by Factory.

A valid PRE census certificate does not itself mean that a proposal passed, that application conformance succeeded, or that a configuration was adopted. Factory must consume the latter canonical state, not a bare snapshot root or off-chain governance replay.

The current `Governance.hs` remains a chain-neutral reference model. `GovernanceAuthorization.authorizationValid` is an event/actor-class mapping, `evidenceValid` checks non-empty evidence-reference strings, and the canonical event schema/replay do not authenticate Cardano transaction credentials or prove PRE census completeness. The inspected `plutus/export/Export.hs` does not export a Cardano governance validator/state carrier. The current code therefore cannot be treated as an on-chain GOV lifecycle or Factory-consumable adopted config.

#### G. G1 closure matrix

| Gate | Normative / required result | Evidence or implementation needed | Current disposition |
|---|---|---|---|
| G1-REP — representation encoding | GOV-13 REP-02 and GOV-14 VOTE-02/VOTE-03 constrain distinct eligible addresses to remain distinct and preserve split/aggregation neutrality | Exact network-bound address-byte encoding and a witness bound to that full address, including script-address handling | **NOT IMPLEMENTED** |
| G1-TIME — snapshot point | GOV-18 freezes snapshot at voting start; current proposal fixture supplies snapshot at ProposalSubmitted and does not bind it to VOTING_OPENED | Exact timestamp/slot/block/finality binding and a snapshot transition that freezes the census at the actual voting-start boundary | **SPEC / MODEL MISMATCH; NOT PROVED** |
| G1-M1A — full-set acquisition | Reproducible whole-UTxO acquisition/reducer at an exact point | — | **PRIVATE-DEVNET PROTOTYPE; bounded provenance** |
| G1-M1B — independent reconstruction | External host/operator preflight, independently rebuilt/caught-up Preprod node and exact-point full-set comparison | — | **NOT RUN; promotion path blocked** |
| G1-M1C — PRE module | Uniform custom signer module, exact canonical message and real stake-weighted PRE certificate | — | **NOT IMPLEMENTED / NOT DEPLOYED** |
| G1-M2A — certificate primitive | Official client verifies the exact custom PRE certificate and its required chain/key registry | — | **M2-A0 Preview transaction-inclusion vector only** |
| G1-M2B — Cardano verifier | Aiken V3 verifies the exact certificate statement and voter leaf/credential binding within ledger limits | — | **NOT IMPLEMENTED / NOT BENCHMARKED** |
| G1-GOV — canonical lifecycle/config | Aiken V3-authenticated GOV transitions and one current adopted application-config state for Factory | — | **NOT IMPLEMENTED ON CARDANO** |

#### H. Next falsifiable sequence — no source promotion inferred

1. Reconcile the exact Cardano entity identifier and voter witness with GOV-13's already-frozen permissionless ledger-entity model; do not add personhood/KYC, hidden address aggregation or a stake-key identity rule by inference.
2. Freeze the voting-start → slot/block/finality mapping and its rollback/late-certificate behavior.
3. Keep the four-file M1-B promotion question on its existing coordination path; no write to `main`, no dispatch, and no new branch/PR are authorized by this audit.
4. Only after an independently reviewed M1-B preflight and a separately authorized restore, capture and compare a complete Preprod Whole-UTxO set at the same exact point; retain raw response evidence and independent full-set comparison, not merely PRE-projection Kupo parity.
5. Freeze the custom PRE module's deterministic message and entity/eligibility vectors, then test signer-local reconstruction and real end-to-end certification.
6. Verify that exact custom certificate and voter membership/credential relation in an Aiken V3 prototype; record the actual on-chain cost and transaction envelope.
7. Implement and qualify the separate GOV lifecycle/config state only after the above proof boundary is independently reviewed and separately authorized.

**G1 remains BLOCKED.** The current progress is a bounded private-devnet whole-UTxO prototype, a verified Preview inclusion-proof primitive and a documented custom PRE-module candidate—not a complete PRE census, on-chain governance capability or Factory authority. No validator, policy, source workflow, ABI, branch, host, wallet, deployment or ledger state was changed by this audit.


---

### 10.26 G1 governance identity and canonical lifecycle — GOV-20…GOV-30 reconciliation (2026-12-26)

**Classification:** exact-head source/test reconciliation. This section distinguishes the frozen GOV-01 → GOV-18 normative rules, subsequent Haskell/reference-model work and the still-missing Cardano authority boundary. It adds no event semantics, identity provider, credential, key registry, signing threshold or on-chain state, and authorizes no implementation.

#### A. Normative source of truth versus later implementation records

The implementation-facing Phase 2 contract explicitly names **GOV-01 → GOV-18** as its source of truth and says it is not itself a conformance certificate. GOV-20…GOV-30 are subsequent corrective, serialization, replay, conformance and authority-analysis records; they do not silently amend the frozen voting representation, linear PRE weight, delegation, quorum, approval, abstention or lifecycle rules.

The later records must nevertheless be read when evaluating implementation readiness:
- GOV-20 corrects adjacent RulesetRegistry version/supersedes validation; it does not add a Cardano authority root.
- GOV-21 specifies the DecisionRecorded → challenge/finality → canonicalization boundary, including open/upheld challenge blocking. This is a lifecycle rule, not a credential-authentication mechanism.
- GOV-22…GOV-27 add canonical payload, serialization, commitment, event/actor-class, evidence-reference and ruleset checks. These establish useful integrity and policy checks, but the records explicitly distinguish event integrity from actor identity, actual evidence authenticity and deployment conformance.
- GOV-28/29 provide Haskell/reference replay and executable conformance evidence for a defined slice. GOV-30 remains a discussion draft and explicitly does not select a generic issuer/key registry, credential model, signer, trust root or authority lifecycle.

#### B. Exact-head Haskell evidence is real, but its scope is bounded

The following Actions runs are associated with the exact source HEAD `fa6bc29a230cd84027c1163f75996adbb066f0eb`:

| Evidence | Exact result | What it establishes | What it does not establish |
|---|---|---|---|
| [Haskell Semantic Conformance #481](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160171) | SUCCESS | Governance, canonical replay, ruleset and Phase 6 Cabal test steps pass on this exact HEAD. The log includes positive/negative snapshot checks, 25% quorum, abstention, delegation conservation, duplicate-event rejection, lifecycle ordering, finalized DecisionRecord binding and conformance-before-canonicalization checks. | No Cardano transaction witness is attached to a voter/delegate/actor; no PRE census proof; no Aiken governance validator; no canonical config UTxO consumed by Factory. |
| [Kernel Invalid-Class Fail-Closed #3821](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160195) | SUCCESS | The kernel regression suite also passed on this exact HEAD. | It is not a Cardano governance deployment or a production authority proof. |
| [Cardano Integration Lab #3144](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51909160197) | FAILURE | The same HEAD's wider integration workflow did not complete successfully. Its Registry findings remain separately classified in §10.18–§10.20. | The overall failure must not be relabelled as a Governance Haskell suite failure; conversely, the Haskell PASS must not be promoted into an on-ledger governance PASS. |

The exact-head Haskell test execution confirms that the named Governance, canonical replay, ruleset and Phase 6 Cabal suites ran and passed. This is evidence for that tested slice only, not a normative-conformance determination: §10.27 identifies a passing post-snapshot delegation fixture that conflicts with GOV-14/GOV-17. It is therefore inaccurate to say that all governance replay tests remain unexecuted or merely a skeleton, but equally inaccurate to claim that the chain-neutral model is fully conformant. The unresolved issues include snapshot/delegation semantics and the boundary between this reference model and authenticated Cardano actors, a complete PRE voting snapshot and a canonical on-chain application configuration.

#### C. Event vocabulary is still not fully represented by dedicated canonical event constructors

GOV-18 defines a 20-event canonical vocabulary. On the inspected branch HEAD, `IMMORTAL/governance/GovernanceEventSchema.hs` has ten `EventType` constructors:

`EProposalSubmitted`, `EProposalClassified`, `EStatusChanged`, `EDecisionFinalized`, `EAdoptionRecorded`, `EConformanceRecorded`, `ECanonicalized`, `EVoteCast`, `EDelegationSet`, and `EGatesSet`.

The current GOV-28 record itself says that 13 normative event identities are still represented through generic `EStatusChanged` or helper/witness paths, and keeps the broader GOV-18 event-vocabulary qualification **OPEN**. Therefore the exact-head Haskell replay PASS is a valid result for the implemented slice, but it does not close the complete GOV-18 canonical event algebra.

Before a Cardano application-config carrier consumes governance history, the compatibility matrix must identify how every normative GOV-18 event identity is represented, validated and replayed. A generic status event must not erase the identity, payload or predecessor semantics of a normative event. No new event constructor or semantics is selected by this audit.

#### D. GOV-30 clarifies the missing credential boundary

The current model has four concepts that must not be collapsed:

1. **Governance representation entity:** the `EntityId` whose snapshot weight is evaluated. Under GOV-13, it is a ledger representation, not a unique human.
2. **Actor identity:** the principal or governed process to whom a specific action is attributed.
3. **Actor class:** the permission category in the canonical event (`Proposer`, `Voter`, `Delegate`, `Reviewer`, `System`, etc.). A class is not a credential or identity.
4. **Credential/signer/submitter:** the credential that proves control or mandate; the key/custodian that produces a signature; and the process that transports the event can be three different things.

The current `Vote.voter` field is an integer `EntityId`; the event adds an `actorClass`, but does not bind that entity or a delegated actor to an authenticated Cardano credential/witness. Delegation accounting tests prove weight conservation in the model; they do not prove the delegate's on-ledger authority to cast that vote. GOV-27's authorization check is an event-type/actor-class matrix, and its EvidenceRef check is structural (non-empty strings). GOV-30 §10.3 and §10.7 explicitly retain these identity/credential/delegation questions as OPEN and do not authorize a new identity registry or signer.

This is not a request to add KYC or personhood. The task is to bind a ledger-entity representation and any permitted delegate to the exact vote/proposal/scope using an explicitly reviewed Cardano credential/control proof, while preserving GOV-13's no-human-identity inference and GOV-14's delegation rules. The encoding and proof mechanism remain unselected.

#### E. No Cardano governance validator is present in the inspected tree

The recursive source-tree inventory at `fa6bc29a` found no Aiken governance/snapshot/vote/delegation modules. `plutus/export/Export.hs` does not export a Governance validator or a canonical governance-state carrier. The Governance Haskell modules are compiled into the chain-neutral/reference and conformance package; their inclusion in the Plutus Cabal source directories does not itself make them transaction validators.

The on-ledger implementation gap therefore has at least three distinct parts:
- a voter/delegate/actor credential proof and authorization boundary;
- a Cardano-verifiable frozen PRE SnapshotState (including a complete PRE census and exact point);
- a separate versioned canonical adopted application-config state, advanced only after the complete applicable GOV lifecycle and gates.

A valid SHA-256 event commitment, Haskell replay PASS, non-empty EvidenceRef, actorClass or off-chain certificate client result cannot substitute for these missing on-chain checks.

#### F. Updated G1 closure matrix

| Gate | Current evidence | Remaining obligation | Disposition |
|---|---|---|---|
| G1-NORM — frozen governance semantics | GOV-01 → GOV-18 and Phase 2 implementation contract | Preserve existing rules; do not reopen them during adapter work | **FROZEN** |
| G1-CORE — chain-neutral Haskell model | Exact-head #481 Governance, replay, ruleset and Phase 6 tests PASS; #3821 kernel suite PASS | Reconcile the observed post-snapshot DelegationSet behavior with GOV-14 before calling the model normatively conformant | **CI PASS; NORMATIVE CONFORMANCE NOT ESTABLISHED** |
| G1-EVENT — full canonical vocabulary | Current `EventType` has ten constructors; GOV-28 retains broader 20-event vocabulary qualification OPEN | Complete the GOV-18 identity/payload/replay compatibility map | **OPEN** |
| G1-REP — ledger entity encoding | GOV-13 REP-02 / GOV-14 VOTE-02 keep distinct eligible addresses separate; `EntityId` remains integer in Haskell | Canonical network-bound address-byte encoding; no credential-based cross-address aggregation | **NOT IMPLEMENTED** |
| G1-ACTOR — voter/delegate authentication | GOV-27 actor-class matrix; GOV-30 identity/credential discussion | Bind the represented entity or governed delegate to a Cardano credential and scoped witness; define revocation/history without introducing personhood | **OPEN / NOT IMPLEMENTED** |
| G1-TIME — snapshot point | GOV-18 freezes snapshot at voting start; current ProposalSubmitted fixture carries the weights earlier and Voting only sets votingOpenedAt | Exact timestamp/slot/block/finality binding and snapshot creation at the actual voting-start boundary | **SPEC / MODEL MISMATCH; NOT PROVED** |
| G1-M1A/M1B — census acquisition | Private-devnet whole-UTxO prototype; no independent Preprod reconstruction | Separate host, restore/catch-up and independent exact-point full-set comparison | **M1A PROTOTYPE; M1B NOT RUN** |
| G1-M1C/M2 — certified census and Cardano proof | Custom module only specified; Preview M2-A0 inclusion-proof test only | Production-network custom PRE certificate, exact proof/circuit/key binding and Aiken V3 verifier with resource evidence | **NOT IMPLEMENTED / NOT QUALIFIED** |
| G1-GOV — canonical application config | Haskell canonical replay slice passes; no governance validator/carrier in Aiken or exported Plutus set | Authenticated on-ledger GOV lifecycle and one current adopted application-config state consumed by Factory | **NOT IMPLEMENTED ON CARDANO** |

#### G. Correct next engineering sequence

1. Preserve the frozen GOV-01 → GOV-18 rules and reconcile the GOV-18 20-event vocabulary against the current ten-constructor implementation; do not silently change the canonical event ABI.
2. Resolve the GOV-13 ledger-entity byte identity and the GOV-30 voter/delegate credential binding separately. Neither may assume a unique human identity, and a signer/submitter is not automatically the represented actor.
3. Freeze the voting-start-to-ledger-point/finality rule.
4. Continue the existing M1-B coordination/promotion path; do not insert its four source/workflow files into PR #70 or create a new branch/PR.
5. After separately authorized independent reconstruction, specify and test the custom PRE module and its certificate/verifier relation.
6. Only then specify the Aiken V3 governance SnapshotState and canonical adopted application-config carrier, with full GOV event identity, actor/delegation authorization, finality and conformance gates.
7. Return to Factory integration only when that canonical config state is independently verifiable on-ledger.

**G1 remains BLOCKED for Factory use.** The exact-head Governance, canonical replay, ruleset and Phase 6 test suites passed; this demonstrates execution of those test suites on the cited HEAD only, not full GOV-14/GOV-17/GOV-18 normative conformance or Cardano on-ledger governance capability. Full GOV-18 event identity, Cardano actor/credential binding, snapshot/delegation semantics, complete PRE snapshot authenticity and the on-chain adopted application-config capability remain unclosed. No source validator, datum/redeemer ABI, workflow, branch, host, wallet, deployment or ledger state was changed by this audit.

---

### 10.27 G1 Cardano representation, authorization and snapshot/delegation conformance (2026-12-26)

**Classification:** source-backed normative-to-implementation gap audit. It reads the frozen GOV-13/GOV-14/GOV-18 rules against the exact shared-branch source and tests at fa6bc29a230cd84027c1163f75996adbb066f0eb, and uses current Cardano Developer Portal documentation for ledger credential mechanics. No governance rule is changed and no identity/credential mechanism is selected. No source code, ABI, workflow, shared source branch, deployment or ledger state is modified; only this existing documentation PR branch is advanced.

#### A. Entity cardinality is constrained by existing acceptance tests

This audit sharpens §10.25.A:

- GOV-13 REP-02: when one holder controls N addresses, all eligible addresses remain valid representations.
- GOV-14 VOTE-02: splitting P across N addresses preserves total voting weight P.
- GOV-14 VOTE-03: aggregating N balances preserves their total weight.

These rules reject an implementation that merges distinct eligible addresses into one EntityId merely because they share a stake key, payment key, custodian or presumed human owner. That is exactly the hidden cross-address aggregation GOV-13 was written to avoid. Address-level distinctness is therefore a frozen behavioral constraint; exact canonical address-byte serialization and authorization of a vote for that address remain adapter questions.

Cardano's full address contains a header/network discriminator, a payment credential and optionally a delegation credential. The payment credential is the spending condition; the delegation credential controls stake delegation and reward withdrawal. The two are not interchangeable. Cardano also permits key-hash or script-hash credentials, and multiple payment addresses may share a publicly visible stake credential ([Cardano address structure](https://developers.cardano.org/docs/developers/curriculum/fundamentals/core-concepts/addresses/)). Thus:
- do not key the representation only by a shared stake credential, because this would collapse addresses that GOV-13 keeps distinct;
- do not assume the payment key hash alone is the whole representation key, because distinct full addresses may carry different stake credentials/network/type data;
- a key-payment address can be authorized through the matching verification-key witness;
- a script-payment address cannot be authorized by pretending its script hash is a public-key signature. Cardano's transaction-level example explicitly makes beneficiary_signs false for a script payment credential and uses script execution for script-controlled paths ([Cardano transaction-level validation](https://developers.cardano.org/docs/developers/onboarding/lectures/advanced/design-patterns/transaction-level-validation/));
- enterprise addresses have no delegation credential, but still have a payment credential. They must not be excluded merely for lacking a stake key.

CIP-30 exposes wallet address discovery, transaction signing and data-signing APIs while the wallet retains the private keys ([Cardano CIP-30 overview](https://cardano.org/glossary/cip-30/), [Cardano wallet connection flow](https://developers.cardano.org/docs/developers/curriculum/dapps/connect-a-wallet/)). This is useful off-chain wallet transport, not by itself a Cardano-verifiable governance transition. The on-chain validator must still bind the actual credential witness or an explicitly verified proof to the exact address bytes, proposal, snapshot, vote/delegation action and scope. No KYC/personhood or universal signer is implied.

#### B. Direct actor-to-entity binding is absent from the current canonical event model

At the exact source SHA:
- Governance.hs declares EntityId = Integer; Vote.voter and both Delegation endpoints are integers, not Cardano credentials or address encodings.
- GovernanceAuthorization.authorizationValid accepts (EVoteCast, Voter) and (EDelegationSet, Delegate) by event-type/actor-class pairing alone. It does not prove that the actor is the voter in the vote payload or the authorized delegator/delegate in the delegation payload ([source lines](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/governance/GovernanceAuthorization.hs#L14-L27)).
- evidenceValid checks that evidence-reference strings are non-empty; it does not resolve or authenticate their contents.
- The canonical event has actorClass, but no separately authenticated actor identity, credential, signature or mandate binding.

Consequently, a structurally valid event marked Voter can still carry an arbitrary integer Vote.voter unless a higher layer performs an authenticated binding. The same issue applies to Delegate and DelegationSet. A Cardano implementation must verify, at the relevant on-chain transition, that:
1. the represented entity is the exact address-level leaf in the frozen snapshot;
2. the signer/validator witness is authorized for that address or is a valid delegate;
3. the action is scoped to the exact proposal, ruleset, snapshot and voting interval;
4. delegated source weight is transferred exactly once and cannot be exercised directly or redelegated.

A CIP-30 signature, actorClass, a non-empty EvidenceRef or an off-chain lookup is not a substitute for that on-chain predicate.

#### C. A concrete GOV-14 mismatch exists in the passing Haskell test path

GOV-14 §9 freezes delegation changes at the canonical snapshot boundary: delegation changes are effective only before the snapshot; after it, new delegation has no effect on the active vote. GOV-18 fixes that snapshot at voting start.

The exact shared-branch source/test path conflicts with this rule:

1. Governance.hs::proposalSubmissionValid accepts a caller-supplied proposalSnapshot when ProposalSubmitted creates the DRAFT proposal; snapshotValid checks only non-negative timestamp, positive supplied weights and distinct supplied IDs. It does not derive the snapshot from Cardano state or bind snapshotAt to the later Voting event ([Governance.hs lines 99–121](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/governance/Governance.hs#L99-L121)).
2. proposalSubmissionValid also requires null (proposalDelegations p); the proposal cannot carry pre-existing delegation into canonical state. The only DelegationSet transition in applyEvent is admitted when proposalStatus p == Voting and voteWindowOpen p at. There is no admitted pre-Voting DelegationSet path in the inspected Governance.hs event model ([Governance.hs lines 106–120 and 310–320](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/governance/Governance.hs#L106-L120)).
3. recordTime handles Voting by setting votingOpenedAt; it does not create, refresh or freeze the snapshot or delegation set at that timestamp. The source has no write to proposalSnapshot after proposal construction ([Governance.hs lines 340–376](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/governance/Governance.hs#L340-L376)).
4. The canonical replay fixture makes the timing mismatch numeric. It creates Snapshot 9 100 in the ProposalSubmitted payload; starts CommunityReview at timestamp 106; computes voteOpenedAt = 106 + 604800 = 604906; then the positive delegationBeforeVote event is timestamped at 604907, one second after voting opens and 604,807 seconds (7 days + 7 seconds) after the supplied snapshot time 100. The test expects this delegation to succeed and later asserts that the delegate receives the source weight exactly once ([test fixture lines 176–246](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/governance/GovernanceCanonicalReplayTest.hs#L176-L246), [post-open delegation and positive assertion lines 255–281 and 597–620](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/IMMORTAL/governance/GovernanceCanonicalReplayTest.hs#L255-L281)).
5. The negative test delegationAfterVote rejects a delegation only after the source entity has already voted. It does not test the normative cutoff at snapshot/voting start.
6. This is the test source actually wired into the compiled Cabal suite: plutus/pre-rich-plutus.cabal declares test-suite governance-canonical-replay-tests with hs-source-dirs ../IMMORTAL/governance and main-is GovernanceCanonicalReplayTest.hs ([Cabal lines 212–224](https://github.com/LiberoNuvola/Immortal-Protocol/blob/fa6bc29a230cd84027c1163f75996adbb066f0eb/plutus/pre-rich-plutus.cabal#L212-L224)). The late-delegation positive fixture is therefore part of the active test suite reported by Haskell Semantic Conformance #481, not an unattached source file.

This establishes two coupled defects, not just one permissive branch: (a) the snapshot payload is accepted before the actual voting phase and is never rebound at Voting; (b) the event model rejects pre-vote-phase delegation while accepting in-vote-phase delegation. GOV-17 OD-12 freezes eligible entities, PRE balances, delegation relationships, proposal-class ruleset, quorum and approval parameters at the deterministic start of voting ([GOV-17 — Temporal + Emergency Rules](https://app.notion.com/p/3dfc4454d6d58148b89eea6dd10f123b)). The exact-head Haskell PASS therefore proves that the current suite accepts this sequence; it does not prove GOV-14/GOV-17/GOV-18 snapshot-bound delegation conformance.

**Finding G1-DEL-01 — normative conformance blocker:** the current reference model has no canonical pre-snapshot delegation path, because initial proposal submission requires an empty delegation list and DelegationSet is admitted only after Voting opens; it then accepts a delegation after the GOV-17/GOV-18 snapshot point. This contradicts GOV-14 §9 and GOV-17 OD-12. Do not repair by changing GOV-14/GOV-17/GOV-18 or moving the snapshot rule. The Haskell model/test contract must be reconciled to the frozen rule under a separate, bounded implementation handoff.

**Required negative/positive vectors before a conformant claim:**
- delegation effective before the exact snapshot boundary: accepted and counted once;
- delegation at/after the boundary: rejected or ignored for the active vote, according to the already frozen cutoff interpretation;
- delegation submitted during Voting but referring to a pre-snapshot state: accepted only if the canonical event history proves it was effective before the snapshot; a caller timestamp cannot backdate it;
- source direct vote after delegation: rejected;
- delegate vote: source weight counted once;
- redelegation of received weight: rejected;
- revocation/change after snapshot: no effect on the active vote;
- same vectors replay identically across independent implementations.

The exact equality/ordering rule for an event timestamp that coincides with the snapshot boundary must follow the canonical event ordering and adopted time model; this audit does not invent a tie-break.

#### D. Snapshot and adopted configuration must remain distinct authenticated state machines

The G1 consumer path still requires two separate on-chain states:

1. **Frozen proposal SnapshotState:** created at the actual GOV-18 voting-start boundary; binds proposal/snapshot IDs, exact Cardano point, PRE asset, address-entity encoding/eligibility versions, complete census root and total, module/certificate identity and frozen ruleset. It is immutable for that active vote.
2. **Canonical adopted application-config state:** advances only after the applicable vote, final decision and challenge/finality outcome, adoption, application conformance and canonicalization have succeeded. It carries the current application config version/commitment that Factory consumes; a snapshot root or off-chain replay is not the adopted config.

The current proposal model's snapshot-in-ProposalSubmitted structure and absence of an on-chain Cardano governance carrier do not implement this transition. The unresolved canonicalization-reference provenance noted in the GOV-28 status record must also be resolved before treating a canonicalized decision as a Factory-consumable state. A passing Haskell replay is not a canonical configuration UTxO.

#### E. Updated G1 dispositions

| Gate | Finding | Disposition |
|---|---|---|
| G1-REP | GOV-13 REP-02 / GOV-14 VOTE-02 keep distinct eligible addresses separate; EntityId remains integer, and exact address bytes/witness are absent | **NOT IMPLEMENTED** |
| G1-ACTOR | Actor class is checked, but voter/delegator/delegate is not bound to a Cardano credential or script authorization | **OPEN / NOT IMPLEMENTED** |
| G1-SNAPSHOT | Current model accepts snapshot data at ProposalSubmitted and does not bind it to VotingOpened | **MODEL / SPEC MISMATCH** |
| G1-DEL | No pre-snapshot delegation event path; only post-Voting DelegationSet is admitted; positive replay accepts voteOpenedAt + 1 | **NORMATIVE CONFORMANCE BLOCKER** |
| G1-GOV-STATE | No Aiken governance validator or Factory-consumable canonical config carrier in the inspected tree | **NOT IMPLEMENTED ON CARDANO** |

The G1-CORE CI runs remain PASS as test execution results. They must not be summarized as full GOV-14/GOV-18 conformance until G1-SNAPSHOT and G1-DEL are reconciled.

#### F. Correct next engineering sequence

1. Preserve GOV-13/GOV-14/GOV-18: address-level distinct representation, linear PRE, direct non-recursive weight-conserving delegation and snapshot at voting start.
2. Correct the chain-neutral model/test contract under a separately authorized handoff so the snapshot (including delegation relationships) is derived/frozen at the actual VotingOpened boundary; ensure canonical history can represent only delegations effective before that boundary and rejects/ignores later mutations for the active vote.
3. Define the Cardano address-byte encoding and key/script authorization path without merging addresses through stake credentials or excluding script-controlled balances by an off-chain heuristic.
4. Bind the exact voting-start time to one network-specific Cardano slot/block/finality point.
5. Continue M1-B/M1-C/M2 evidence work; the independent PRE census and Aiken V3 verifier remain necessary.
6. Implement the on-chain SnapshotState and, separately, the adopted application-config state only after the above semantics and evidence are qualified.

**G1 remains BLOCKED for Factory use.** This audit found a concrete normative mismatch in a test path that previously passed, not a reason to reopen governance rules. No Haskell source, Aiken validator, datum/redeemer ABI, workflow, shared source branch, host, wallet, deployment or ledger state was changed; no new branch was created and only the existing documentation PR branch advanced.


### 10.28 Kody/Kodus generated rules and actual review coverage (2026-12-26)

This section separates three different things that must not be conflated: generated Kody Rules, repository coding-agent instructions, and a completed Kody PR review.

#### A. Kody Code Review is installed, but this PR was explicitly skipped

Fourteen completed PR #70 Kody checks were verified as skipped: thirteen historical heads in the table below plus the then-current head `d01534307d5ab926d399f0c8ffaee3425c188d19`.

| PR HEAD | Kody check run | Result |
|---|---:|---|
| `b8e692564d232ee8c1c54fd0ec0b2308b1bbc5d6` | `160730810285` | `completed / skipped` |
| `d9ecb7bd0d8f325c5cfd1fa32fe0ce09ae92bb46` | `160772246973` | `completed / skipped` |
| `69a4b7ac82956a41a9f85b923ef8bedf57a7aa23` | `160772477102` | `completed / skipped` |
| `d1efaea3a066f9608008737f683f2deb129f2055` | `160772768601` | `completed / skipped` |
| `496728b5025db922552167e261cb9fb9fbad8790` | `160773409622` | `completed / skipped` |
| `8a4eed6605895582a7bbce124b05fa1f54af6150` | `160773671042` | `completed / skipped` |
| `874c10f4733d11fa3a68fb8ab23187735e28ab81` | `160774268951` | `completed / skipped` |
| `92f97ef47508ada64f16d48a3756e120a8823573` | `160774839949` | `completed / skipped` |
| `4733717ab4b6e4ca937583045c77a09e9e9de408` | `160775204615` | `completed / skipped` |
| `a69eb38ba01a0421064de66cfff45528ebdff083` | `160778898563` | `completed / skipped` |
| `de61d220f53995088d1665d31aea476ef805761c` | `160779050587` | `completed / skipped` |
| `fab0d38d68409ebab569c0d1b68622b97da2d052` | `160779416302` | `completed / skipped` |
| `88b61ef0b07d7b60164e95d6c7fc8772bfaedd9f` | `160779739531` | `completed / skipped` |
| `d01534307d5ab926d399f0c8ffaee3425c188d19` | `160779906610` | `completed / skipped` |


All fourteen checks are named `Kody Code Review`, are attributed to app `Kody AI`, have output title `Code Review Skipped`, zero annotations, and the same reason:

`Branch Mismatch — Review only runs on specific target branches (Target branch 'work/immortal-green-closure' is not the repository default branch, and no base branches are configured)`.

This is not a clean Kody review and not a finding against the code; it is an explicit coverage/configuration skip, reproduced after a later documentation commit. To obtain Kody reviews on this existing integration lane, the Kodus repository review configuration must include `work/immortal-green-closure` among its allowed target/base branches. Do not change the PR base, create another branch, or promote the source branch merely to satisfy the reviewer configuration. No Kodus setting was changed by this audit.

GitHub evidence: [check run #160730810285 on the earlier HEAD](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160730810285) and [check run #160772246973 on HEAD `d9ecb7bd`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160772246973), plus [check run #160772477102 on HEAD `69a4b7ac`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160772477102), and [check run #160772768601 on HEAD `d1efaea3`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160772768601), and [check run #160773409622 on HEAD `496728b5`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160773409622), and [check run #160773671042 on HEAD `8a4eed66`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160773671042), and [check run #160774268951 on HEAD `874c10f4`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160774268951), and [check run #160774839949 on HEAD `92f97ef4`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160774839949), and [check run #160775204615 on HEAD `4733717a`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160775204615), plus [check run #160778898563 on HEAD `a69eb38b`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160778898563) and [check run #160779050587 on latest HEAD `de61d220`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160779050587), plus [check run #160779416302 on HEAD `fab0d38d`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160779416302) and [check run #160779739531 on latest HEAD `88b61ef0`](https://github.com/LiberoNuvola/Immortal-Protocol/runs/160779739531).

#### B. Generated Kody Rules are separate from PR review notifications

Kodus currently publishes two pages with a different description of the source PR states: the [How-to guide](https://docs.kodus.io/en/knowledge_base/how-to-generate-rules-automatically) says closed PRs, while the detailed [Automatic Rules Generation reference](https://docs.kodus.io/en/how_to_use/code_review/learning/kody_rules_generation) explicitly says open or closed PRs. The detailed page also adds constraints absent from the how-to summary: comments must be longer than 100 characters; bot and Kody comments are excluded; existing rules are considered to avoid repetition; generation runs per repository; and generated rules apply to all files until a path is set. Both pages describe an initial lookback of three months and subsequent weekly lookback of one week. The detailed reference gives Saturday 00:00 São Paulo time as the default schedule (self-hosted instances may override it). The open-versus-closed scope is therefore **DOCUMENTATION CONFLICT / UNRESOLVED**, not a settled premise for this audit.

Both pages say generated rules carry origin `Kody-generated`; by default they become active immediately, while enabling `Kody knowledge approval` sends new rules to `Pending review` until a person approves or discards them. The detailed reference says generation itself is off until enabled (at Global or Repository scope) and that existing active rules are enforced on the next code review. Until the actual Kodus settings are inspected, this audit does not assume automatic generation is enabled for this repository.

Kodus separately identifies the `Kody Rules Generated` email/in-app event as an informational notification sent to every active member. It is not the same event as a PR review result, and it does not establish that a specific PR was reviewed. See [Kodus Notifications](https://docs.kodus.io/en/how_to_use/organization/notifications).

Therefore an email about generated rules is evidence of a rules-generation notification only. It must not be recorded as a Kody review PASS, nor as proof that the generated rules were inspected or approved.

**Observed notification evidence supplied by the repository owner (screenshot):**

- Sender: `Kody from Kodus <noreply@notifications.kodus.io>`.
- Subject: `New Kody Rules generated for LiberoNuvola-AvEniySEA075z6iS`.
- Body states: `1 new rule` was generated for `LiberoNuvola-AvEniySEA075z6iS` based on recent code review activity.
- Displayed rule title: `Name Serialized Fields to Match Their Actual Semantics`.
- CTA: `View Kody Rules`.

This confirms that at least one generation-notification event reached the owner and identifies one generated-rule title. The screenshot does not expose the rule ID, complete instructions, why/examples, severity, path glob, scope (Global/Repository/Directory), inheritance source, or Active versus Pending review state. The received timestamp is not visible in the screenshot. The new rule must therefore be inventoried, not silently treated as active project policy.

**Potential source-area correlation — NOT ATTRIBUTED:** the repository has a nearby ticket-identity/serialization decision in [Issue #58](https://github.com/LiberoNuvola/Immortal-Protocol/issues/58) and [PR #59](https://github.com/LiberoNuvola/Immortal-Protocol/pull/59). In PR #59's candidate source at commit `3113824ebdc39e1dda13eb48c33920b6c95f1ae8`, `TicketSerialIdentity` exposes `tokenNameAscii` and `tokenNameHex` from the same decimal UTF-8/ASCII Counter serial bytes; `MintSerialResult.tokenName` returns the ASCII name, `assetId` returns policy ID plus the token-name hex, and `ticketNonce` remains a separate datum/commitment field. The protocol-owner decision recorded in Issue #58 explicitly keeps `ticketNonce` separate from the serial. This is a plausible area to compare with the new rule's instructions because its title concerns naming serialized fields. It is **not evidence that PR #59 generated the rule**: the rule body and generation provenance are absent from the email screenshot, and the PR #59 GitHub review-submission and inline-thread inventories are empty. Do not rename fields, change serialized schemas, or alter commitment/ABI semantics based on the title alone.

#### C. Repository files that Kody may read versus dashboard-only rules

The inspected shared source tree at `work/immortal-green-closure @ fa6bc29a230cd84027c1163f75996adbb066f0eb` contains:

- `AGENTS.md` — present as a tracked repository-wide agent operating instruction file.
- No `.kody/rules/` directory.
- No root `rules/` directory.
- No `kodus-config.yml`.
- No tracked `CLAUDE.md`, `.cursorrules`, `.cursor/rules/`, `.windsurfrules`, `.github/copilot-instructions.md`, `.sourcegraph/**/*.rule.md` or `.aider.conf.yml`.

Kodus documents `Coding-agent instructions` as a separate setting, off by default; when enabled it reads files such as `AGENTS.md`, `CLAUDE.md` and Cursor rules to check changes against them. This does not turn those files into generated Kody Rules. See [What to review](https://docs.kodus.io/en/how_to_use/code_review/configs/what_to_review).

The absence of `.kody/rules/` in this Git tree does **not** prove that the Kodus dashboard has no active Global, Repository or Directory rules. There is direct evidence that dashboard rules were already being applied to this repository: Kody review comments on [PR #61](https://github.com/LiberoNuvola/Immortal-Protocol/pull/61), dated 2026-12-24, explicitly report rule violations and link to rule records, including:
- [Record Exact Transaction Identifiers, CBOR, ExUnits, and Collateral Details](https://app.kodus.io/settings/code-review/1010938083/kody-rules/dc21abaf-47f4-40ec-966d-c1fbb9e3fb2f?teamId=117e2442-a4c7-48de-ae4b-8c9b71db7096), referenced by review comment `5043140800`;
- [Use Structured Provider Error Fields Instead of Regex Over Encoded Script Bytes](https://app.kodus.io/settings/code-review/1010938083/kody-rules/aeb3d24a-b3ee-45e0-9fe4-a2022b49751d?teamId=117e2442-a4c7-48de-ae4b-8c9b71db7096), referenced by review comment `5043340567`;
- [Assert Collateral Inputs Are Disjoint From Spending and Reference Inputs](https://app.kodus.io/settings/code-review/1010938083/kody-rules/ffc9a34e-8e98-4fa7-af86-427e9f0de001?teamId=117e2442-a4c7-48de-ae4b-8c9b71db7096), referenced by review comment `5043457496`;
- [Verify Exact Provider API Routes Against Pinned Image Version](https://app.kodus.io/settings/code-review/1010938083/kody-rules/e70e9c8f-3a17-4ed4-98d9-98b40b435d25?teamId=117e2442-a4c7-48de-ae4b-8c9b71db7096), referenced by review comment `5043457118`.

These links demonstrate specific existing rule records and their application in PR #61 review comments on that date; they do not prove their present status or scope. The newly emailed rule is a separate record whose ID and instructions remain unseen. Dashboard-managed rules can exist outside this repository's Git tree; a centralized config repository could also hold versioned rule files. The actual full inventory, current active/pending/paused states, inheritance, severity, paths and instructions remain **NOT INSPECTED**. The supplied screenshot exposes one new notification title but not its linked rule record or full content.

#### D. Minimum read-only Kody rule audit before treating generated rules as project policy

Open Code review → Kody Rules, select Global and the repository scope (then inspect any applicable Directory scope), search for the exact title `Name Serialized Fields to Match Their Actual Semantics`, and open its rule card. Kodus documents that a rule card exposes its importance, complete instructions and, where available, Bad/Good examples. Also inspect Organization → Activity logs for the rule's CREATE/ADD event, actor, level, date and change details when that feature is available to the workspace. Capture the Kody Rules list at Global, Repository and Directory scopes, including for every rule:

1. name/ID and origin (`Kody-generated`, manually created, library, or file/MCP origin);
2. scope, inheritance source and path globs;
3. severity, enabled/paused/locked/pending state;
4. complete instruction text and examples;
5. creation/update date and whether `Kody knowledge approval` was enabled when generated.

Then compare the active instructions against `AGENTS.md`, the current Coordination Baseline, frozen GOV/BeaconRegistry constraints and the exact code paths under review. Flag duplicated or contradictory rules, stale branch-specific assumptions, rules that silently impose implementation authority, and false-positive patterns. Do not approve, delete, pause or rewrite any rule as part of this read-only audit.

Until that inventory is inspected, generated Kody Rules are **external review inputs, not ratified IMMORTAL policy**. The notification emails alone are insufficient to establish their content, scope or approval state.

#### E. Review coverage disposition

| Reviewer/evidence channel | Current evidence | Disposition |
|---|---|---|
| Kody Code Review on the inspected PR #70 heads through `d0153430` | All fourteen completed checks (including current-at-that-time run `160779906610`) skipped due to target/base mismatch | **NO COMPLETED REVIEW; latest verified check was skipped** |
| Kody Rules | PR #61 comments evidence several pre-existing rules applied on 2026-12-24; owner screenshot confirms one newly generated title `Name Serialized Fields to Match Their Actual Semantics`, but its record/instructions/scope/status are unseen | **EXISTING RULE APPLICATION CONFIRMED; NEW RULE TITLE ONLY** |
| Repository agent instructions | `AGENTS.md` exists; Kody coding-agent-instructions setting is not observable from GitHub | **FILE PRESENT / KODY CONSUMPTION UNKNOWN** |
| CodeRabbit | Completed review run `eed8e759` examined the PR diff from `209ae2de` through `d1efaea3` and returned three documentation findings; the G1 matrix finding was fixed in `496728b`, and the conformance wording/review-head scope are corrected in `92f97ef4`. The current PR HEAD `88b61ef0` was not covered by that run; a later review request was not completed because Kodus/CodeRabbit reported trial usage pricing unavailable. | **LATEST HEAD NOT REVIEWED** |
| GitHub Actions on PR #70 HEAD | `docs-link-check`, `no-result-dependent-authority`, `declaration-conformance` succeeded | **WORKFLOW CHECKS PASS; NOT AI REVIEW** |

CodeRabbit's external review environment could not independently read the private/internal GOV-14/GOV-17/GOV-18 Notion source pages. The normative mismatch in §10.27 is instead based on the separate direct Notion fetch and exact GitHub source/test inspection recorded in this audit; CodeRabbit's inability to fetch those pages is a limit on its independent cross-check, not evidence that the normative source is unavailable to the project.

No Kody or CodeRabbit result changes the G1 dispositions in §10.27. No source, workflow, branch, Kodus workspace setting, generated rule, ABI, deployment or ledger state was changed.


### 10.29 Owner clarification — autonomous profiles, shared namespace and bounded fallback (2026-12-27)

This section records and reconciles the 2026-12-27 protocol-owner clarifications in [Issue #49 comment 8109695380](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8109695380) and [Issue #49 comment 8109817954](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8109817954). It is a design/acceptance update only. It does not approve an ABI, validator, minting policy, script topology, workflow, deployment or implementation handoff.

#### A. Autonomous assurance profiles

- **B1 — AUTHORIZED:** a complete configured-publisher path. It must open, publish, verify and complete a round without B2/B3.
- **B2 — ATTESTED:** a complete, independently specified attestation and verification path. It must operate without B3.
- **B3 — VERIFIED:** an independent higher-assurance publisher-independent canonicality path; its Materios proof work continues in Agent C's lane and is not a prerequisite for B1 or B2.

The intended preference/fallback order for each new round is:

`B3 VERIFIED → B2 ATTESTED → B1 AUTHORIZED → HALT`

A B1-only first deployment may remain a bounded rollout. It must not become a permanent system-wide restriction or a Factory-lifetime profile lock. The logical namespace, Factory sequence and uniqueness boundary remain shared; the profile is selected independently for each new round and then remains immutable for that round.

#### B. One namespace sequence; no per-profile duplicate issuers

The owner has reaffirmed one serialized Factory state-thread per logical game/deployment namespace and one Registry identity per opened round. The Factory identity/lifetime identifies the namespace and its single monotonic round cursor. The selected assurance profile does not create a second namespace or sequence.

Three unrelated B1/B2/B3 Factory STTs must not independently issue the same logical numeric round. If profile-specific validators, scripts or Registry paths are considered, they must remain subordinate to the single namespace sequencing/uniqueness mechanism, or to another independently proven mechanism that prevents cross-profile duplicate issuance.

Agent B design obligations:

1. Specify how one logical namespace maintains one monotonic round cursor across B1/B2/B3.
2. Specify how permissionless OpenRound selects only a profile permitted by canonical adopted policy.
3. Bind the selected profile and policy version immutably to the round without silently changing the existing seven-field Registry datum.
4. Ensure every consumer rejects cross-profile, cross-namespace, duplicate-round and stale-predecessor identities.
5. Specify how a bounded B1-first rollout permits later B2/B3 eligibility without a second sequence or a B3 dependency for B1.

These are requirements, not a choice of token-name encoding, additional datum fields, validator topology or migration ABI. Those options remain open for explicit comparison and review.

#### C. Policy-bounded selection and evidence semantics

The canonical adopted namespace policy must bound, at minimum, the preferred profile, minimum permitted profile, allowed profiles, fallback order and policy/config version. A caller cannot choose a profile below the configured floor, outside the allowed set or out of order.

For a new round only:

- **Absent/unobtained higher-profile evidence before opening:** a submitter may try the next profile only when canonical policy permits it and that next profile's own complete evidence predicate passes. The protocol cannot tell whether the stronger package was unobtainable or simply omitted by the submitter.
- **Policy floor governs the guarantee:** the ledger guarantees only that the selected profile is allowed, at or above the adopted minimum floor, and its own evidence predicate passes. A policy permitting lower profiles allows a caller to choose one even if stronger evidence may have existed elsewhere; do not describe this as selecting the objectively highest available profile.
- **Floor-specific HALT:** if policy requires B3, missing/omitted B3 evidence means HALT; the transaction cannot fall back to B2/B1. If B2 is the minimum, B1 is not an allowed fallback.
- **Malformed, stale, unauthorized, replayed, contradictory or invalid evidence:** reject/conflict; never use it as a fallback signal.
- **No false availability claim:** Cardano cannot infer that an external service is offline merely because the caller omits its evidence or reports a timeout. Without a separately designed and adopted objective availability proof, the protocol must not claim global unavailability or objectively highest availability.
- **After opening:** profile, policy version, namespace, round, target and evidence contract/references are immutable. No retroactive downgrade, target/profile substitution or profile mixing.
- **No privileged selector:** no backend, publisher, relayer, keeper, uptime service or administrator may issue a discretionary fallback command. OpenRound remains permissionless; no per-round signer is introduced.

#### D. Economic and acceptance invariants

B1/B2/B3 are assurance profiles, not economic modes. Profile choice/fallback must not alter PRE-RICH ticket admission, Economic Gate, EEV/USDM authority, liabilities, reserve, exposure, ProtectedCapital, payout rules or the 500×P limit.

The acceptance matrix in §10 is expanded accordingly. At minimum it must show full B1 completion without B2/B3, full B2 completion without B3, a lower permitted profile selected despite a stronger package being omitted (without a false highest-available claim), HALT when the selected profile is below the policy floor, reject/conflict for invalid higher-profile evidence, public/immutable selected-profile and policy binding, shared sequence uniqueness across profiles, and identical economic admission/accounting invariants.

#### E. G1/G2 remain distinct proof gates

G1 is the common canonical governance/configuration boundary; it must authenticate the profile-selection policy and its version. G2 must be specified independently for each selectable profile: B1's deterministic target and publisher-observation contract; B2's target and attestation contract; B3's target plus publisher-independent Materios finality/authority/state proof. B3's G2 proof path must not become a hidden runtime dependency of B1 or B2.

**Disposition:** the owner has settled the system-wide autonomy, preference order, shared namespace uniqueness boundary and fallback semantics. Agent B still owes the non-circular topology and immutable per-round profile/Registry binding design. G1 and each profile's G2 remain blocked until their own evidence/verifier contracts pass. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


#### F. Policy-floor guarantee — 2026-12-27 owner clarification

The owner clarification [Issue #49 comment 8109862145](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8109862145) makes the fallback guarantee explicit. Without an independently verifiable availability signal, the ledger cannot distinguish a higher-profile package that genuinely could not be obtained from a submitter who chose not to present it. A permissionless caller may therefore open under a lower profile whenever the adopted policy allows that profile and the selected profile's own evidence predicate passes, even if stronger evidence might have been obtainable elsewhere. This is not a validator defect; it is the unavoidable consequence of permissionless selection under a policy that permits fallback.

The exact guarantee is: **the round uses a profile permitted by the adopted policy, at or above its minimum assurance floor, and the evidence predicate for that selected profile passes.** The protocol does not prove that the profile was the highest globally available at opening.

If B3 assurance is mandatory for a class of rounds, G1 policy must set B3 as the minimum floor for that class; missing or omitted B3 evidence then produces HALT, never B2/B1 fallback. A B2 floor similarly excludes B1. The selected profile and policy version must be public and immutable, and participants must not be shown a B3-level assurance claim for a B2/B1 round. The negative/positive vectors are added to §10.


## 10.30 — Aiken multi-purpose Factory and profile-bound RoundBinding candidate (2026-12-27)

**Classification:** DESIGN COMPARISON / PROTOTYPE CANDIDATE ONLY. No ABI, token-name encoding, sentinel value, script topology, source change, implementation handoff or deployment is approved by this section.

This section responds to the shared-namespace decision in [Issue #49 comment 8109817954](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8109817954), the policy-floor clarification in [comment 8109862145](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8109862145), and the D3 seventh-field/publisher-independence gate in [comment 8110253287](https://github.com/LiberoNuvola/Immortal-Protocol/issues/49#issuecomment-8110253287).

### A. Aiken capability confirmed; repository qualification is still absent

Aiken validators can contain multiple purpose handlers in one `validator` block. The official Aiken validator guide lists `mint` and `spend` as separate handlers; the common-design-patterns guide explicitly documents that a `mint` handler and `spend` handler in the same validator share the same script hash. The example uses that shared hash as both the STT minting policy and the state UTxO's payment credential:

- [Aiken — Validators / multiple handlers](https://aiken-lang.org/language-tour/validators)
- [Aiken — Common Design Patterns / State Thread Token](https://aiken-lang.org/fundamentals/common-design-patterns)
- [Cardano Developer Portal — Native Token identifiers](https://developers.cardano.org/docs/build/native-tokens/overview/)
- [Cardano Developer Portal — unchecked mint inputs and exact policy mint maps](https://developers.cardano.org/docs/developers/curriculum/smart-contracts/security/vulnerabilities/unchecked-inputs/)

This validates the **language-level feasibility** of a single multi-purpose Factory candidate with `spend` and `mint` handlers under one hash. It does not qualify the IMMORTAL scripts, parameter ordering, serialization, cost, or ledger behavior. The repository's isolated Reveal package is pinned to Aiken v1.1.22 / Plutus V3 / stdlib v3.1.0 and explicitly says it is not deployable; the prototype must use the exact approved toolchain and a separate, minimal conformance fixture before any production integration.

### B. Candidate transaction topology

One logical namespace has one Factory multi-purpose script `H_F`:

- `spend` validates the unique Factory state input, canonical predecessor, next-round cursor, current adopted G1 policy and exact continuing Factory output.
- `mint` handles the one-shot Factory bootstrap and subsequent per-round identity issuance. Bootstrap and OpenRound must be distinct redeemer/state-machine branches. Bootstrap consumes the exact pinned seed and creates the exact initial Factory output; OpenRound must consume the continuing Factory state and cannot use the bootstrap branch again.

This is **not** the existing strict one-shot `GenesisCarrierMintPolicy` reused for all later issuance. The combined `H_F` policy is a state-thread issuance policy with a one-time Bootstrap branch and a separate OpenRound branch: the latter must itself require exactly one canonical Factory-state input carrying the Factory STT, and must mint only the new round-identity name. The `spend` handler independently validates the same predecessor/continuation. The seed is consumed only in Bootstrap; it is not an ongoing authority and cannot be used to mint later rounds.
- All unsupported purposes fail closed. There is no per-round signer, keeper, publisher, backend or administrator gate.
- The Factory state UTxO contains exactly one continuing Factory STT. A successful OpenRound consumes it and creates exactly one continuing Factory state output with the cursor advanced by one. Competing transactions from the same predecessor cannot both be accepted.
- The Factory mint branch issues one round identity asset under `H_F`; no other asset name under the Factory policy may be smuggled into the same mint. The policy must inspect its complete own-policy mint map, not merely check that one expected token is present.

For the selected profile, one profile verifier script `H_Bx` (x = 1, 2 or 3) is invoked in the **same OpenRound transaction**:

- Its `mint` handler validates only that profile's opening predicate and creates one profile marker.
- Its `spend` handler rejects every spend, making the marker/record output a permanent reference UTxO. Unsupported purposes fail closed.
- The marker and the full `RoundBindingV1` datum are placed in one output at the exact `H_Bx` script address. The output must contain exactly one marker token under `H_Bx`, with the same binding commitment as the Factory identity. The policy checks the exact output and datum at creation; consumers later verify the marker and datum.
- The Factory's `spend` handler checks that the selected verifier policy is permitted by the adopted G1 profile policy and that its marker is minted in this same transaction. The profile verifier checks the same transaction contains the expected Factory identity and exactly one Registry output. This mutual transaction-level binding prevents a standalone or copied marker from being substituted.
- The Registry output carries the Factory identity asset `(H_F, bindingHash)` in its `Value` and retains the existing seven-field `BeaconRegistryDatum`. No eighth field is introduced.

This marker means only that the selected profile's **OpenRound predicate** executed and passed. It does not claim that later RegistryPublish, external observation, complete round execution, or settlement has already passed. Those remain separate profile-specific lifecycle predicates.

### C. RoundBinding commitment candidate

The immutable RoundBinding should commit to at least:

- binding schema/version and a domain separator;
- namespace identity (also enforced by `H_F`);
- numeric round and the canonical progression position;
- selected profile and profile-verifier policy/script identity;
- adopted G1 policy hash/version and allowed-profile/floor commitment;
- complete target commitment (network, round, mainchain reference, version);
- profile-specific opening-evidence commitment and a distinct publication/evidence-contract identifier;
- the exact `brRelayerPkh` field value and its profile-scoped interpretation (configured signer versus no-signer sentinel);
- any profile-specific publisher/attester identity that is actually part of the selected contract.

A candidate digest is:

`bindingHash = blake2b_256(domainSeparator ++ serialise_data(RoundBindingV1))`

The 32-byte digest fits the Cardano asset-name maximum of 32 bytes. Under two different policy IDs, the same asset name identifies two different assets: `(H_F, bindingHash)` is the Factory round identity and `(H_Bx, bindingHash)` is the profile marker. The exact domain separator, encoding, record field order, hash function API, and golden vectors are **not selected**. The record must use a fixed constructor/field order and a deterministic encoding; maps or implementation-dependent off-chain JSON serialization must not define the commitment.

### D. Acyclic script-hash dependency candidate

A non-circular build order to prototype is:

1. Compile `H_F` without parameterizing it by the resulting Registry or profile-verifier hashes.
2. Derive `H_F`; this is the Factory identity namespace and Factory STT policy ID.
3. Compile Registry script `H_R` with `H_F` as an identity parameter.
4. Compile profile verifiers `H_B1`, `H_B2`, `H_B3` with the already-derived `H_F` and, if required by their checks, `H_R`.
5. Put `H_R` and the currently permitted profile-verifier identities in the authenticated initial Factory/config state. The Factory code reads these values from its datum/reference configuration; it is not parameterized by them.
6. Compile/rebind all consumers to the approved `H_F`, `H_R`, and the profile-binding read contract.

There is no hash cycle in this dependency order: `H_F` does not depend on `H_R` or `H_Bx`; those scripts may depend on `H_F`; and the Factory's authenticated state can contain their hashes as data. This remains a paper topology until Aiken compilation, exact script-hash reproduction and ledger transactions prove it.

### E. Required atomic predicates

The Factory and selected profile verifier must both inspect the same transaction and agree on the same binding:

**Factory spend/mint predicates**

- exactly one Factory input carrying the Factory STT at the canonical Factory address;
- exactly one continuing Factory output carrying quantity one of that STT;
- the predecessor datum and G1 adopted policy are canonical and current;
- round equals the one permitted next sequence position; no per-profile cursor exists;
- selected profile is in the adopted allowed set and at/above the minimum floor;
- its verifier identity is the one currently authorized by G1 for that profile/version;
- exactly one Factory identity token is minted for `bindingHash`, with no extra own-policy asset names, no duplicate output, and no burn;
- exactly one Registry output at the configured Registry address carries that identity token and the seven-field Pending datum;
- exactly one profile marker is minted by the authorized `H_Bx` policy and placed with the matching RoundBinding datum at the matching verifier address.

**Profile verifier mint predicates**

- its own policy ID is authorized for the selected profile and policy version;
- the selected profile matches the verifier being executed; B1 cannot mint a B2/B3 marker, and vice versa;
- that profile's own opening evidence/target predicate passes;
- the transaction contains exactly one matching Factory identity and exactly one matching Pending Registry output;
- the RoundBinding content, target, policy version, evidence commitment and `brRelayerPkh` semantics match the Registry and canonical configuration;
- the own-policy mint map contains only the exact expected marker asset at quantity one; no extra names, duplicate marker, or burn is accepted.

Both scripts must count and compare complete relevant inputs, outputs, mint entries and addresses/credentials. Checking only that a desired token appears is insufficient: Cardano's own security guidance warns that a policy which ignores other names under its currency symbol can authorize unintended assets.

### F. Profile fallback is a policy floor, not a global availability detector

The preference order `B3 VERIFIED → B2 ATTESTED → B1 AUTHORIZED → HALT` can be exposed as the adopted policy's preferred ranking/order, but without an independently verifiable availability signal it cannot be enforced as “the highest globally available profile.” On-chain enforcement is limited to:

- selected profile belongs to the adopted allowed set;
- selected profile is at/above the adopted minimum floor;
- the selected profile's own opening predicate passes;
- the actual selected profile and policy version are public and immutable.

A submitter may choose a lower permitted profile even if a stronger package might have been obtainable elsewhere. If B3 is the floor, omitted B3 evidence means HALT. Invalid/stale/unauthorized/replayed/contradictory evidence for a profile actually presented/relied upon means reject/conflict, not downgrade. The profile-specific G2 contract must define how canonical/recognizable supplied evidence is identified so invalid presented evidence cannot be silently ignored. Never infer service outage from an omitted proof.

### G. `brRelayerPkh` and profile-specific publication are a separate binding

The opening verifier marker does not itself solve the seventh-field semantics. The D3 contract in §7.3 applies:

- B1 copies the configured B1 publisher PKH into `brRelayerPkh`; the later RegistryPublish requires its signature.
- B2 remains open between a configured B2 attester/publisher PKH and an authenticated permissionless proof-based mode with a fixed sentinel.
- B3 must not use the active unconditional B1 signer rule. A no-signer sentinel is a candidate, but it is not selected. A profile-aware B3 RegistryPublish branch must verify B3 evidence without requiring a designated publisher signature.
- The exact sentinel, profile-specific redeemer/evidence transport, and validator hash topology remain open. No eighth field or `btVersion` overloading is permitted.

### H. Alternative topologies to compare before implementation

| Candidate | Strength | Cost / unresolved risk |
|---|---|---|
| **One H_F Factory + H_F round NFT + H_Bx marker/RoundBinding output** | Strong explicit binding of namespace/round to one executed profile verifier; preserves seven-field Registry datum; supports autonomous profile scripts and one cursor. | Adds one permanent RoundBinding UTxO per round, another marker asset, a verifier policy and extra reference reads. Requires exact cross-script atomic predicates. **Preferred prototype candidate, not adopted.** |
| **Profile-specific Registry script credentials under one H_F cursor** | Profile identity can be reflected in the Registry payment credential while one shared Factory still sequences openings. | Does not alone bind policy version, target and evidence contract; consumers must know the canonical allowed H_R for the round and prevent address/path confusion; hash/version migration is more complex. |
| **H_F NFT name commits to profile/binding, with no verifier marker** | Minimal asset count and no second marker policy. | Proves Factory issuance and the contents of a commitment, but does not prove that the selected profile verifier executed its predicate. Requires another proof-of-execution design or is insufficient for the intended marker guarantee. |

No option is selected by this comparison. The first is the recommended minimal prototype to falsify, not an implementation decision.

### I. Resource, immutability and lifecycle consequences

- The RoundBinding output is intended to be permanent and reference-readable. Its profile validator must reject spending; it cannot be “updated in place.” A correction requires a new separately authorized round identity/transition, not mutation of the old binding.
- This adds at least one persistent UTxO per opened round, marker asset and reference read. It increases minimum-ADA occupancy, output count, serialized transaction size and consumer execution cost. Exact byte/ExUnit measurements are mandatory.
- The Registry itself must preserve its full `Value` across Pending → Ready; the Factory identity cannot be burned or moved to an unrelated output.
- A verifier policy must check its complete own-policy mint map for the exact expected marker and reject unexpected token names/quantities; likewise for the Factory policy. A presence-only check is unsafe.
- A profile marker proves only the verifier's opening predicate, not publication, canonical external truth beyond that predicate, or economic admission. No marker may bypass the unchanged Economic Gate or other PRE-RICH invariants.

### J. Acceptance tests for the prototype

1. Factory bootstrap: wrong seed, seed replay, wrong initial G1 config, wrong Factory output address/datum/token quantity, duplicate Factory STT and counterfeit Factory.
2. Shared sequence: two keepers submit OpenRound from the same predecessor; at most one accepted; stale predecessor rejected; next opening works only from the continuing Factory state.
3. Cross-profile: B1/B2/B3 openings all consume the same cursor; no profile-specific Factory can issue the same namespace/round.
4. Atomic marker: missing marker, wrong verifier policy ID, wrong marker name, marker quantity 0/2, duplicate marker output, altered RoundBinding datum, unexpected own-policy token name or burn all reject.
5. Binding: mismatched namespace, round, selected profile, target, verifier version, adopted policy hash/version, evidence contract or `brRelayerPkh` value rejects in Factory, verifier and consumer.
6. Floor: B3 floor + missing B3 proof = HALT; B2 floor + B1 selection rejects; valid B2 selected when B3 proof is omitted is permitted if policy allows it; no “B3 unavailable” claim is emitted.
7. Evidence: malformed, stale, unauthorized, replayed or contradictory evidence that is supplied/identified as the selected profile's package rejects/conflicts and never triggers a lower profile. The exact recognition/cross-profile conflict rule is part of each G2 verifier contract.
8. Publication: B1 requires its configured signer; B3 succeeds without a publisher signer only with the B3 proof predicate; B1 signer alone cannot satisfy B3; B2 tests follow the owner-approved B2 mode.
9. Legacy isolation: current Haskell V2 Registry, ticket MintPolicy and currently loaded Haskell V2 PrizeValidator cannot silently consume any new Factory-backed B1/B2/B3 Registry. The Registry remains datum-nominated / signer-gated, while MintPolicy and PrizeValidator are first-match readers with no Factory/profile binding. Keep them confined to their old script identities and outstanding legacy state until separately qualified profile-aware replacements and exact DApp/Adapter hash rebinding are complete.
10. Consumer parity: RegistryPublish, Haskell V2 ticket MintPolicy, Haskell V2 PrizeValidator while loaded, Aiken V3 SyncBeacon/PrizeValidator candidate, and TypeScript/relayer selectors must all resolve and compare the same Registry identity + RoundBinding. Test fake Ready, cross-profile, cross-namespace, duplicate, stale and first-match-conflicting references; Aiken V3 qualification must not be treated as evidence that the currently loaded Haskell V2 PrizeValidator factory was rebound.
11. Economics: identical PRE-RICH admission, EEV/USDM authority, liability, reserve, exposure, ProtectedCapital and payout invariants for B1/B2/B3.
12. Resources: compile the exact approved Aiken version, derive reproducible hashes, measure bootstrap/OpenRound/RegistryPublish/Issue/SyncBeacon transactions and ExUnits, and retain raw ledger outcomes separately from harness status.

### K. Unresolved decisions / authority boundary

- Exact Factory, Registry and profile-verifier topology and whether the marker is placed in the RoundBinding output or another token-bearing output.
- Exact binding record schema, constructor order, domain separator, hash API and asset-name derivation.
- Exact B1/B2/B3 opening predicates and later publication evidence transport.
- B2 `brRelayerPkh` mode (attester signature versus permissionless proof).
- B3 sentinel value/encoding and profile-aware no-signature RegistryPublish predicate.
- G1 Cardano-authenticated adopted policy/config and G2's independent target/evidence contract for every selectable profile.
- How to identify a supplied but invalid higher-profile proof versus truly omitted evidence, without inventing a global availability oracle.
- Exact migration boundary for old Haskell V2 B1 state and outstanding tickets.
- SkipRound eligibility/terminal marker representation.
- Exact Aiken compilation, serialization, transaction size, ExUnits and ledger evidence.

This design remains **NOT IMPLEMENTED / NOT QUALIFIED / NOT AUTHORIZED**. It does not change Haskell V2 scripts, Aiken V3 Reveal/carrier/economics, the seven-field datum, redeemers, workflows, deployed hashes or ledger state.


## 10.31 — G1 canonical policy activation with stable Factory identity and cursor (2026-12-27)

**Classification:** DESIGN / SOURCE-BACKED READINESS ANALYSIS / NON-NORMATIVE CANDIDATE. This section does not implement a governance verifier, define a new governance rule, select a token/schema/ABI, authorize B2/B3 activation, or permit source/deployment changes. It answers the remaining activation-boundary question from §10.30 and the initial B1-only manifest correction.

### A. The required distinction: approved policy versus active Factory policy

A future transition from the bounded initial configuration allowedProfiles = {B1} to a policy that also allows B2 and/or B3 must satisfy two different claims:

1. **Governance claim:** a PRE-RICH Application proposal changing the exact namespace profile policy passed the complete applicable GOV lifecycle and became canonical.
2. **Factory activation claim:** the Factory has atomically begun using that exact canonical policy version for *new* rounds, without changing its namespace identity or round cursor.

A vote, an off-chain governance replay, a policy JSON file, a non-empty evidence URL, a signed server response, or a new verifier hash does not establish both claims. Approval, adoption, conformance and canonicalization remain distinct. The GOV-18 application predicate is ACCEPT_APP = QUORUM ∧ APPROVAL_>50 ∧ APPLICATION_CONFORMANCE; the applicable finality, adoption, conformance and canonicalization events must still be represented and checked in their specified order.

The policy update changes only the permitted assurance profile for future OpenRound actions. It must not change the IMMORTAL constitution, PRE-RICH economics, the Factory's namespace identity, a previous round's binding, or the target/proof contract of an already-open round.

### B. What the current governance implementation actually supplies

The inspected shared source baseline work/immortal-green-closure @ fa6bc29a230cd84027c1163f75996adbb066f0eb contains a chain-neutral governance model and canonical-event/replay modules. That is useful input, but it is not a Cardano-verifiable G1 authority:

- Governance.hs::Snapshot carries a supplied list of (EntityId, Weight); snapshotValid checks non-negative time, positive weights and distinct EntityIds. It does not derive weights from the PRE ledger at the exact voting-start point or prove denominator completeness.
- ProposalSubmitted carries the snapshot. proposalSubmissionValid requires no delegations in the submitted proposal, while the active DelegationSet transition accepts a delegation during Voting. The current exact-head path therefore still has the GOV-14/GOV-17/GOV-18 snapshot/delegation-cutoff mismatch recorded in §10.27; it cannot yet be used as an authoritative G1 snapshot proof.
- CanonicalEvent.actorClass is a role category, not a concrete actor identity or Cardano credential. GovernanceAuthorization.authorizationValid maps event type to actor class; it does not authenticate a credential, bind it to an actor, or prove that a voter/delegate is the represented EntityId.
- evidenceValid checks that evidence-reference strings are non-empty. CanonicalizationRecord contains string references and a mandatoryGatesResolved Boolean; those fields are not themselves proofs that the referenced decision, conformance and canonicalization artifacts exist or validate on Cardano.
- GovernanceCanonicalReplay models decision finalization, adoption, conformance and canonicalization as distinct canonical-event payloads, but the Plutus export set contains no governance validator or Factory-consumable canonical ApplicationConfig state. The exported scripts in plutus/export/Export.hs do not establish this G1 path.
- GOV-30 remains a DISCUSSION DRAFT / NO NORMATIVE DECISION / NO IMPLEMENTATION AUTHORIZED for generic authority roles, actor/credential binding and key lifecycle. Its actor-identity clarification explicitly says the current generic Governance event path does not bind an authenticated credential to an actor.

Therefore, the canonical governance record is not yet an authenticated on-chain input that the Factory can safely consume. The gap is not solved by trusting the submitter of an UpdateProfilePolicy transaction or by adding an owner/admin key.

### C. Candidate state boundary — one canonical ApplicationConfig per namespace

A candidate design is one **CanonicalApplicationConfig state UTxO per logical game/deployment namespace**, distinct from the Factory state but never split into B1/B2/B3-specific configuration cursors.

At the semantic level, the configuration state would commit to:

- the exact namespace and Factory identity it governs;
- a monotonically increasing application-policy version and its content hash;
- preferred profile, minimum permitted profile, allowed profile set and fallback order;
- exact verifier identities and profile-specific opening/publication evidence-contract identifiers for each enabled profile;
- the B1 publisher identity and B1-specific contract only when B1 is enabled;
- the profile-scoped brRelayerPkh semantics and any separately approved B2/B3 mode;
- the target-derivation contract/version and the consumer/deployment compatibility manifest needed for that configuration;
- the canonicalized Application decision/version and predecessor configuration commitment from which this policy was derived.

These are semantic commitments, **not an approved datum, token name, script hash, field order or ABI**. The state identity must be authenticated by a unique genesis/configuration anchor and a verifier that permits successor state only from the canonical governance path. A datum or hash at a known address is not sufficient.

The Factory state would mirror the active applicationPolicyVersion and applicationPolicyHash. The values must match the one current authenticated CanonicalApplicationConfig state. The G1 configuration UTxO is namespace-wide state, not a second Factory and not a per-profile sequence.

### D. Candidate transition sequence

The intended sequence is:

1. **Propose a complete policy successor.** A PRE-RICH Application proposal names the exact namespace, current policy hash/version, successor policy hash/version and complete new profile policy. The proposal must identify the exact B2/B3 verifier identities, G2 evidence contracts and compatibility/migration scope being enabled. It cannot be an open-ended instruction to “enable B2/B3”.
2. **Complete the canonical GOV lifecycle.** The proposal follows the frozen Application governance process, including the authentic and complete voting-start PRE snapshot, actor/credential-to-representation binding, voting/delegation cutoff, decision finality, adoption, required application conformance and canonicalization. The canonicalization target must be this exact ApplicationConfig successor and must bind its predecessor and version transition.
3. **Produce an authenticated canonicalization witness.** The G1 governance verifier establishes that the exact successor policy has a valid Application decision, adoption, required conformance and canonicalization record. This witness binds the complete successor policy, its namespace, predecessor hash/version, decision identity and canonical version. It is proof material for activation; it is **not yet the active CanonicalApplicationConfig state**. A list of event IDs, non-empty references or an off-chain replay result is not sufficient.
4. **Activate against the shared Factory predecessor.** A permissionless UpdateProfilePolicy transaction consumes the current Factory state and the current active CanonicalApplicationConfig state, verifies the canonicalization witness for the exact successor, and produces both continuing successor states:
   - Factory STT quantity remains exactly one under the same H_F; Factory lastRound is unchanged; only the active G1 version/hash and the verifier/profile policy state advance.
   - The unique CanonicalApplicationConfig state identity continues with the exact canonical successor and its version/predecessor.
   - No Registry output, per-round identity NFT, profile marker, round increment or economic action is created by a policy update.
5. **Use the active policy for subsequent rounds.** OpenRound reads the unique current CanonicalApplicationConfig state and checks it against the version/hash mirrored in the Factory datum. The selected profile must be allowed, at or above the policy floor, and validated by its own verifier. The new RoundBinding records the active policy version/hash. The Factory continues the same one-round sequence.

The profile policy may be extended only by a later canonical G1 successor. A new verifier identity in a config file or a Factory datum does not make that verifier authorized until the canonical transition and Factory activation both succeed.

### E. Serialization and stale-policy protection

The key safety property is that **OpenRound and UpdateProfilePolicy must contend on the same unique Factory predecessor**.

| First accepted transaction | Consequence for the competing transaction |
|---|---|
| OpenRound consumes Factory predecessor F_n under config C_n | A policy update built from F_n is stale. It must rebuild against the continuing Factory state; the round already opened remains bound to C_n. |
| UpdateProfilePolicy consumes F_n and C_n, producing F_n' and C_n+1 with the same lastRound | An OpenRound built against F_n/C_n is stale and must rebuild against F_n'/C_n+1. It cannot open under the old policy after activation. |
| Two policy updates target the same F_n/C_n | At most one canonical successor can consume the predecessor. The losing update must not create a competing policy version. |

The old CanonicalApplicationConfig UTxO is consumed by a policy update, so a reference to that spent predecessor cannot be used after the update has confirmed. The Factory's mirrored active hash/version also prevents a mismatched or unrelated config state from being used. The exact reference/input topology is a prototype detail, but a design that permits a stale policy reference after a newer policy is active is unacceptable.

The UpdateProfilePolicy transition is permissionless: any participant may assemble and submit it when the canonical successor proof is valid. There is no policy-owner signature, publisher approval, keeper, uptime oracle or administrative command. The source of authority is the independently verified G1 canonicalization proof.

### F. Bounded B1-first rollout and B2/B3 activation gate

The first deployment may start with a canonical initial configuration whose allowedProfiles = {B1}. This is an initial rollout constraint, not a permanent Factory-code or Factory-lifetime B1 lock.

A later G1 policy can add B2 and/or B3 only when all of the following are satisfied for the exact proposed configuration:

- the relevant profile's complete G2 target and evidence contract is independently specified and qualified; B1 and B2 do not call B3 as a hidden prerequisite;
- the exact profile verifier identity is authenticated and its opening/publication predicates have adversarial and ledger evidence;
- the unchanged seven-field Registry contract has the approved profile-scoped brRelayerPkh semantics; B3 does not pass through the unconditional legacy V2 signer check;
- RegistryPublish, ticket MintPolicy, PrizeValidator, SyncBeacon and every relevant TypeScript/relayer selector use the same Factory identity + RoundBinding contract;
- the currently loaded Haskell V2 BeaconRegistry, MintPolicy and PrizeValidator paths are either explicitly isolated to their old legacy state or replaced/rebound under a separately qualified deployment manifest. An Aiken V3 PrizeValidator test does not prove that src/loadValidator.ts has stopped loading the Haskell V2 factory.
- the exact script-hash/parameter/reference-script and outstanding-ticket migration/compatibility matrix is passed before the new profile is enabled.

A successful policy update affects **new rounds only**. Existing rounds retain their original Factory identity, selected profile, policy version, target, brRelayerPkh interpretation and evidence contract. No policy update can rewrite, downgrade, upgrade or reclassify an already-open round.

### G. Rejection conditions and required G1 tests

The candidate must reject:

1. direct Factory-datum/config mutation with no canonicalized Application decision;
2. a proposal that is voted Accepted but lacks required finality, adoption, application conformance or canonicalization;
3. a decision/config proof with missing actor identity, credential proof, actor-to-permission binding or representation/delegation binding;
4. an incomplete, stale or substituted PRE snapshot, incorrect denominator, late delegation, duplicate EntityId, or a vote/delegation that does not match the frozen voting-start snapshot;
5. a config successor with the wrong namespace, wrong predecessor hash, skipped/repeated policy version, wrong proposal class/target, altered verifier identity or mismatched profile policy;
6. an update with a different Factory identity, altered cursor, wrong/duplicated Factory STT, unexpected mint/burn, Registry output or round identity;
7. an OpenRound that presents an old config after a newer policy update has activated, selects a profile outside the allowed set or below the floor, or mislabels the selected assurance;
8. an attempted update that changes an already-open round's binding or alters PRE-RICH economics.

Positive concurrency tests must show that OpenRound and UpdateProfilePolicy from the same Factory predecessor cannot both be accepted; the loser re-reads current state and retries. A successful policy update must preserve H_F and lastRound exactly while advancing only the policy version/hash. A later OpenRound must use the new policy and the same namespace cursor.

### H. Disposition

This is the preferred **G1 activation candidate**, not an implementation-ready path. The current governance event/replay model does not yet authenticate Cardano actors/credentials, prove the complete PRE voting-start snapshot, reconcile the GOV-14 delegation cutoff, or expose a canonical ApplicationConfig state validated by an on-chain governance boundary. There is no such governance validator/state carrier in the inspected Plutus export set.

Accordingly:

- the initial allowedProfiles = {B1} configuration has not been approved for deployment merely by appearing in this design;
- B2/B3 verifier hashes must not be added as active allowed profiles until the canonical G1 transition and exact consumer qualification pass;
- the Factory identity and cursor can remain architecturally stable across versions, but that property has not yet been demonstrated by compiled scripts or ledger tests;
- Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.

No source, validator, ABI, token encoding, workflow, branch topology, wallet, transaction, deployment or ledger state was changed by this analysis.

### 10.32 — G1-DEL-01 correction contract, snapshot acceptance matrix and Factory/G1 anchor integration (2026-12-27)

**Classification:** DOCUMENTATION / SOURCE-BACKED CORRECTION CONTRACT / NON-NORMATIVE IMPLEMENTATION READINESS. This section does not alter GOV-14/GOV-17/GOV-18, select a new event or datum ABI, authorize Haskell/Aiken source changes, create a governance validator, or qualify PRE census authority. It records the exact defect in the current chain-neutral reference model and the acceptance properties that a corrected model and any future Cardano/Aiken verifier must satisfy.

#### A. Normative boundary — snapshot means voting start, not proposal submission

The frozen governance contract already determines the relevant semantics:

- GOV-14 §7–9: delegation is direct, non-recursive, weight-conserving and effective only before the canonical snapshot boundary. After the snapshot, new delegation, revocation, redelegation and PRE transfers do not alter the active vote.
- GOV-17 OD-12: the deterministic start of Voting freezes eligible entities, PRE balances, delegation relationships, proposal-class ruleset, quorum and approval parameters.
- GOV-18 and the Phase-2 implementation contract: snapshot = Voting start; the temporal sequence and the ordinary GOV lifecycle remain unchanged.

For one proposal, let **T_v** denote the exact canonical voting-start boundary. The conformance contract is:

1. The authoritative snapshot is the eligible PRE voting state at **T_v**, not a snapshot nominated when the proposal is submitted or when CommunityReview opens.
2. A delegation change is effective for this vote only if it is canonical and effective strictly before **T_v**. An event at or after **T_v** cannot change the active vote.
3. At **T_v**, eligibility, weights and the complete direct-delegation map become immutable for the proposal's active vote.
4. Every vote is evaluated against that one frozen state. A delegator cannot also cast a direct vote for weight already delegated; a delegate cannot redelegate received weight; the same PRE weight is counted at most once.
5. The snapshot point, the delegation cut-off and the Cardano ledger point used to prove the PRE balances must refer to one deterministic, common boundary. A wall-clock label or a submitter-provided timestamp alone does not establish that correspondence.

The strict-before rule is deliberate: equality with **T_v** is not “before the snapshot”. The exact timestamp/slot/block/finality mapping remains an independent G1 proof obligation; this section does not invent that mapping.

#### B. Exact source defect — G1-DEL-01 remains present on the inspected shared HEAD

Read-only inspection of `work/immortal-green-closure @ fa6bc29a230cd84027c1163f75996adbb066f0eb` confirms all of the following:

1. `Governance.hs::proposalSubmissionValid` accepts a supplied `proposalSnapshot` at `ProposalSubmitted`, and requires `null (proposalDelegations p)`. The Proposal therefore begins with an already-populated snapshot but no pre-existing delegation state.
2. `Governance.hs::recordTime` handles transition to `Voting` by setting `votingOpenedAt = Just at`; it does not reconstruct, refresh or freeze the PRE snapshot and delegation set at that boundary, nor does it require `snapshotAt == at`.
3. The only `Governance.hs` `DelegationSet` branch requires `proposalStatus == Voting` and an open vote window. Thus the active model has no canonical pre-Voting delegation path, while it admits delegation after the snapshot should already have been frozen.
4. `GovernanceCanonicalReplayTest.hs::voteProposalFixture` supplies `Snapshot 9 100 [(10,60),(20,40),(30,20)]`. The test opens Voting at `106 + communityReviewSeconds`, then its purported valid `delegationBeforeVote` event is timestamped `voteOpenedAt + 1`. The positive replay expects this post-snapshot delegation to succeed and counts the delegator's 60 units at delegate 20.
5. The negative `delegationAfterVote` fixture rejects a delegation after the source has already voted. That is a useful double-vote guard, but it does not test the actual GOV-14/GOV-17 cut-off: the delegation is already late when it occurs, even if the source has not yet voted.
6. `plutus/pre-rich-plutus.cabal` wires `governance-canonical-replay-tests` directly to `../IMMORTAL/governance/GovernanceCanonicalReplayTest.hs`. The positive late-delegation fixture is therefore part of the active Cabal suite, not an unattached example.

This is a normative-conformance defect in the chain-neutral Haskell reference model/test contract. A successful Haskell test run only confirms that the current implementation accepts its fixture; it does not turn the fixture's semantics into the frozen GOV rule. Do not repair it by moving the normative snapshot earlier, changing the five-day voting window, changing thresholds, or treating a post-snapshot delegation as valid.

#### C. Corrected reference-model contract — semantics first, representation still open

A future correction to the existing model must satisfy these properties without silently selecting an ABI:

- Before Voting begins, the proposal's canonical state can record and revise valid direct delegations for the proposal, subject to the normative scope and the strict **T_v** cut-off. The exact pre-voting lifecycle phases and event representation must be reconciled with the already-defined GOV lifecycle; no new governance authority is implied.
- The authoritative PRE snapshot and the delegation set that is effective at **T_v** are frozen together at the Voting transition. The snapshot's boundary must match that transition's canonical time/point. A stale snapshot created at proposal submission must not silently remain authoritative.
- If the required snapshot evidence is unavailable, incomplete, stale or inconsistent at Voting start, the transition must fail closed rather than open voting with a guessed or caller-selected denominator.
- Once Voting has opened, delegation mutation, revocation, redelegation and balance changes cannot alter the active proposal's snapshot. A separate later governance action may affect a future proposal only under its own lifecycle.
- Replay must derive the same frozen snapshot/delegation state from the ordered canonical inputs. An invalid or late event must not mutate canonical state.
- The correction must preserve the GOV-14/17 representation rules: eligible ledger entities remain distinct as specified; no aggregation merely because addresses share a payment key, stake credential, presumed owner or custodian; linear PRE weight and direct non-recursive delegation remain unchanged.

The exact Haskell type shape (for example, whether snapshot evidence is represented as pending input, a distinct SnapshotState, or a VotingOpened payload) is intentionally undecided. Do not append fields, rename constructors or change serialization until the source and owner decision path have reviewed the complete impact. This is an acceptance contract, not an instruction to patch production Haskell.

#### D. Corrected reference-model test matrix

| ID | Input / adversarial condition | Required result |
|---|---|---|
| G1-DEL-01-PRE | Valid delegation is recorded before **T_v**, to an eligible direct delegate, with no cycle or prior delegation | Accepted; frozen into the Voting snapshot exactly once |
| G1-DEL-01-PRE-REVOKE | Delegation is revoked/replaced strictly before **T_v** | Only the final canonical pre-snapshot relation is frozen |
| G1-DEL-01-AT | Delegation mutation timestamp equals **T_v** | Rejected for the active vote |
| G1-DEL-01-POST | New delegation at **T_v + 1** (or any later point) | Rejected or recorded only as a future-proposal action; active snapshot unchanged |
| G1-DEL-01-POST-REVOKE | Revocation/redelegation after **T_v** | No effect on active-vote weight |
| G1-DEL-01-SNAPSHOT | Snapshot is submitted at proposal creation and differs from the canonical Voting-start snapshot | Stale supplied snapshot cannot become authoritative |
| G1-DEL-01-BIND | `snapshotAt` does not equal the canonical Voting-start boundary | Voting transition rejects |
| G1-DEL-01-EMPTY | Snapshot/census proof is missing at Voting start | Voting cannot open |
| G1-DEL-01-DOUBLE | Delegator attempts to vote directly after its weight was delegated | Reject; no double counting |
| G1-DEL-01-REDELEGATE | Delegate attempts to delegate received weight onward | Reject; no recursive delegation |
| G1-DEL-01-CYCLE | Direct-delegation graph contains a cycle, self-delegation or duplicate delegator | Reject |
| G1-DEL-01-CONSERVE | Sum of represented effective weight differs from eligible snapshot weight because of duplication or multiplication | Reject |
| G1-DEL-01-REPLAY | Same canonical pre-snapshot events and snapshot point replayed twice or in a different order | Duplicate/reordered history rejected; deterministic state preserved |
| G1-DEL-01-IMMUTABLE | Late event attempts to change a frozen delegation/snapshot | Reject without state mutation |
| G1-DEL-01-ABSTAIN | Delegate casts Abstain using the aggregate effective weight | Weight counts toward quorum only, not Yes+No approval |
| G1-DEL-01-WINDOW | Vote is cast before Voting opens or after the canonical close | Reject |

At minimum, the current positive fixture must be inverted: move `delegationBeforeVote` to a genuinely pre-`T_v` phase and assert `eventTimestamp < T_v`; add explicit equal-boundary and post-boundary negative twins. Keep the existing “source already voted” negative test because it proves a distinct no-double-vote property.

#### E. Future Cardano/Aiken V3 proof and transaction matrix — not yet implemented

The inspected shared source baseline contains no Aiken governance snapshot/delegation validator or governance state carrier in `plutus/export/Export.hs`. The existing Aiken V3 Reveal/SyncBeacon candidate is not a governance verifier. Therefore the following is a future proof/ledger acceptance matrix, **not a claim that runnable Aiken governance tests currently exist**.

| ID | Future Aiken/ledger operation | Required ledger-verifiable property |
|---|---|---|
| G1-AIK-SNAPSHOT-01 | Open Voting / create the proposal's unique frozen SnapshotState | Consumes the current pre-vote proposal state; proves the exact voting-start point and complete PRE census statement; emits one unique snapshot state bound to proposal, network, ledger point and ruleset version |
| G1-AIK-DELEGATE-02 | Register/change/revoke a direct delegation before snapshot | Accepted only under the canonical pre-snapshot boundary and authenticated authority for the represented entity; state transition is serialized against snapshot creation |
| G1-AIK-CUTOFF-03 | Competing delegation update and Voting snapshot target the same predecessor | At most one valid ordering is accepted; once snapshot creation wins, stale delegation update cannot alter the active vote; if a delegation update is canonically finalized before **T_v**, it is included |
| G1-AIK-LATE-04 | Submit delegation/revocation/redelegation at or after snapshot | Reject or prove it is future-only; never mutate the frozen SnapshotState |
| G1-AIK-VOTE-05 | Cast For/Against/Abstain | Proves eligible entity/credential binding, one vote per representation, fixed weight, and no direct vote by a delegator for delegated weight |
| G1-AIK-WEIGHT-06 | Delegate votes with received weight | Direct-only, exactly-once accounting; no recursion, multiplication, duplicate or omitted weight |
| G1-AIK-REPLAY-07 | Replay old snapshot/delegation proof or use another proposal's state | Reject wrong proposal, network, point, ruleset, predecessor, duplicate state token or stale snapshot |
| G1-AIK-CENSUS-08 | Submit incomplete/substituted PRE census commitment | Reject omission, duplicated entity/address, wrong asset policy/name, inconsistent quantities, split/aggregation violation or a point not equal to **T_v** |
| G1-AIK-FINALITY-09 | Use an unfinalized/rolled-back ledger point or mismatched certificate/point | Reject; no snapshot or vote authority is created |
| G1-AIK-CONFORMANCE-10 | Verify GOV lifecycle through finalization/adoption/conformance/canonicalization | Each distinct stage and its exact predecessor/evidence is required; a vote or snapshot alone cannot activate ApplicationConfig |
| G1-AIK-ECON-11 | Compare otherwise identical proposals/configurations across profile states | Governance/profile selection must not modify PRE-RICH economic inputs or admission/accounting invariants |

The exact script topology, redeemers, datum constructors, proof format, policy ID, token name, slot/point selection and Aiken version remain unselected. The tests must be implemented against the eventual reviewed Aiken V3 design and run with exact compiled hashes, CEK/CPU/memory, transaction bytes and local-ledger accept/reject evidence. Haskell reference-model tests, synthetic fixtures and off-chain proof checks cannot stand in for these ledger results.

#### F. Keep the PRE census proof separate from the delegation lifecycle fix

G1-DEL-01 is necessary but does not prove that the snapshot denominator is authentic or complete. The separate PRE census gate must still establish:

1. The canonical PRE asset identity (policy ID and asset name) and exact Cardano network.
2. The deterministic mapping from GOV Voting start to one ledger slot/block/hash and required finality depth.
3. The canonical eligible ledger-entity/address-byte representation, respecting GOV-13 and GOV-14's split/aggregation neutrality; do not merge distinct eligible addresses by common credential or presumed human.
4. A complete enumeration of all eligible PRE holdings at the same point, with no omitted, duplicated, split, substituted or double-counted output/entity and with exact quantity conservation.
5. Independent reconstruction/attestation and a verifier that checks the actual commitment/proof, public inputs, trust anchor and point binding. A Merkle membership proof for supplied leaves, a sum over those leaves, a Mithril immutable-file proof, an indexer response or two cooperating processes on one host is not by itself proof that no eligible holder was omitted.
6. Ledger-verifier feasibility and adversarial measurement: exact Aiken V3 script hashes, serialized proof/reference inputs, CEK/CPU/memory and the 16,384-byte transaction ceiling, plus positive and negative local-ledger tests.

M1-A, M1-B and M2-A0 retain the bounded evidence classifications in §§10.21–10.24. A successful independent full-node reconstruction could strengthen the computational reference, but it does not silently replace the complete census proof/verifier gate.

#### G. Owner review additions — Factory/G1 anchor graph and Registry Value continuity

The owner review of §10.31 accepted its documentation-level lifecycle and activation clarification, while keeping all G1 authority and implementation claims OPEN. The subsequent owner comment [#8113512655](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8113512655) adds two prototype acceptance requirements:

**G.1 Registry Value conservation across Pending → Ready**

§10.30's Registry publication prototype must add a direct, named exact-Value preservation test. For each profile-specific RegistryPublish path:

- Positive: the complete input Registry `Value` equals the complete continuing Ready Registry `Value` exactly, with no unapproved asset, lovelace or quantity delta; the Factory identity token remains quantity one in the continuing Registry.
- Negative: reducing lovelace; removing or transferring the Factory identity NFT; changing any other asset quantity; adding an unexpected asset; duplicating or redirecting the continuing Registry output — all reject.
- This is not satisfied by checking the datum fields, checking token presence only, or verifying only one expected output. The current Haskell V2 validator remains quarantined; no request to modify it is made here.

**G.2 Authenticated G1 configuration identity in the Factory hash/bootstrap graph**

The acyclic hash/build graph in §10.30.D must be extended to include the G1 configuration verifier and state identity:

- The Factory `H_F` must authenticate the unique current CanonicalApplicationConfig reference by its authenticated state identity, not merely accept a datum at a known address.
- The design must show how the G1 verifier identity and/or configuration-state token identity is pinned by the one-shot genesis/bootstrap trust root, independently of any untrusted mutable policy datum.
- The graph must show the exact dependency direction from bootstrap trust anchor → G1 verifier/state identity → current authenticated config state → Factory policy/hash check, and reconcile that with the existing Factory/Registry/profile-verifier hash dependencies without introducing a cycle.
- A same-address counterfeit config, wrong/missing/duplicated state token, quantity other than one, wrong namespace/Factory identity, stale or spent predecessor, altered config hash/version and unrecognized successor must all reject.
- The exact scripts, state-token encoding and bootstrap mechanism remain design decisions. This is a feasibility/acyclicity proof obligation, not a selected topology or ABI.

#### H. Disposition and allowed next steps

- G1-DEL-01 is **CONFIRMED / NORMATIVE CONFORMANCE BLOCKER** in the inspected chain-neutral model and its active positive replay fixture.
- The corrected Haskell reference-model behavior and tests are specified here but **NOT IMPLEMENTED**.
- Aiken V3 governance snapshot/delegation proof path is **NOT PRESENT / NOT QUALIFIED** in the inspected source baseline; the matrix above defines future acceptance criteria only.
- PRE census authenticity/completeness, actor/credential and representation binding, voting-start point/finality, GOV-18 on-ledger lifecycle, canonical ApplicationConfig state, and G1 bootstrap identity remain **BLOCKED**.
- Factory Registry Value conservation and authenticated G1 configuration anchor are additional §10.30 prototype gates; neither is ledger-qualified.
- Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**. PR #70 remains documentation-only and Draft. No Haskell/Aiken/TypeScript source, ABI, workflow, branch topology, wallet, transaction, deployment or ledger state was changed by this section.

### 10.33 — dedicated VOTING_OPENED event and exact source/test correction seam (2026-12-27)

**Classification:** SOURCE-PATH AUDIT / IMPLEMENTATION DESIGN CANDIDATE / NON-NORMATIVE. This section refines §10.32 after tracing the current canonical event schema, replay conversion, direct Haskell API, Cabal suite wiring and snapshot consumers. It does not authorize or apply any source change. It does not add a governance rule: GOV-18 already defines `VOTING_OPENED`, and GOV-14/GOV-17 already freeze the delegation map and voting snapshot at that boundary.

#### A. A generic status event cannot carry the authoritative snapshot

The Phase-2 contract already lists a distinct `VOTING_OPENED` canonical event. The active schema in `GovernanceEventSchema.hs` currently has ten event types, but no `EVotingOpened` constructor and no typed voting-open payload. Instead:

- `PayloadStatusChanged ProposalId ProposalStatus Timestamp` is used to represent entry into Voting.
- `GovernanceCanonicalReplay.canonicalPayloadToGovernanceEvent` converts that payload into the legacy `StatusChanged` constructor.
- `canonicalLifecycleAdmission` explicitly prevents generic shortcuts to Accepted, Rejected, Adopted and Canonical, but does not prevent generic `StatusChanged ... Voting ...`.
- `Governance.hs::recordTime` only writes `votingOpenedAt`; it does not bind or refresh `proposalSnapshot`, freeze the delegation map, or require `snapshotAt == votingOpenedAt`.

Consequently the canonical Voting transition has no typed payload in which to prove which snapshot became authoritative. Fixing only the `DelegationSet` predicate would still leave the old proposal-submission snapshot controlling voting weights.

**Required representation seam:** use the already-normative `VOTING_OPENED` identity as a dedicated canonical event with a typed payload carrying the proposal ID, the authoritative snapshot and the exact voting-start timestamp. Its replay handler must atomically set Voting state, the snapshot and the opening time. Generic `EStatusChanged / PayloadStatusChanged ... Voting ...` must be rejected at the canonical boundary; it cannot remain an alternate way to open a vote without the snapshot.

#### B. The authoritative snapshot must not exist as frozen state at ProposalSubmitted

The inspected proposal model requires a concrete `Snapshot` in `Proposal` at creation. `proposalSubmissionValid` validates that snapshot, and `PayloadProposalSubmitted` canonical serialization commits to `snapshot_id`, `snapshot_at` and `snapshot_weights`. Existing fixtures therefore insert a snapshot before the seven-day CommunityReview and reuse it at Voting.

That is structurally incompatible with the frozen rule unless ProposalSubmitted's snapshot is explicitly only a non-authoritative placeholder. The clearer candidate model is an explicit **snapshot-pending** state (for example, an optional snapshot) and a frozen snapshot supplied only by the typed `VOTING_OPENED` payload. Do not use a magic empty snapshot as an implicit authority marker unless its status and rejection rules are explicit.

This affects more than `Governance.hs`:

- `GovernanceEventSchema.canonicalPayloadText` currently serializes snapshot fields inside ProposalSubmitted. The canonical creation payload/commitment and its golden vectors must be revised coherently so that ProposalSubmitted commits to proposal metadata, not to an authoritative future voting snapshot.
- `GovernanceDecisionWitness.decisionRecordValid` derives snapshot ID/time, eligible weight and all tally values directly from `proposalSnapshot`; it must fail closed unless the proposal has a frozen voting snapshot.
- Quorum, approval, vote-weight and finalization paths must consume only that frozen snapshot. There must be no fallback to a proposal-created, caller-supplied snapshot.
- Canonical event serialization/commitment tests must bind the complete new VotingOpened payload, including the snapshot contents and point/time binding. This is a canonical event-format change even though it does not change GOV-14/GOV-17 rules.

The exact Haskell type migration and any compatibility/version treatment for existing canonical byte fixtures remain to be reviewed before editing. The example optional-snapshot representation is a design candidate, not an approved ABI.

#### C. Delegation has two validation stages because the snapshot does not yet exist

The current `delegationValid Snapshot [Delegation]` combines graph validity with membership checks against snapshot weights. That is suitable for validating a frozen delegation map, but it cannot be used unchanged to accept delegations before Voting if the authoritative snapshot is created at Voting start.

The corrected behavior needs two distinct checks:

1. **Before T_v — relationship structure:** accept a canonical delegation change only while the proposal is in a pre-Voting phase. Validate the graph independently of the not-yet-frozen snapshot: no self-delegation, duplicate delegator, recursive chain, cycle or second active delegation by the same source. The event must be ordered before the VotingOpened event. Do not claim that the source or recipient is eligible merely because an off-chain ID was supplied.
2. **At T_v — snapshot membership and freeze:** the dedicated VotingOpened handler receives the authoritative snapshot, verifies its exact boundary, then checks that every delegation source and direct recipient is an eligible entity in that snapshot. It validates non-recursion and weight conservation against the frozen balances. If an active delegation refers to an entity absent from the snapshot or the snapshot is malformed, the transition fails closed rather than silently dropping, reallocating or counting the weight.

After VotingOpened, no new delegation, revocation or redelegation can mutate the active proposal. A separate proposal may use a later delegation state under its own lifecycle.

This separation preserves GOV-14's representation semantics: do not merge distinct eligible addresses because of a common key, stake credential, custodian or inferred human. The address/entity mapping and credential authority are still separate G1 obligations and are not solved by this chain-neutral graph validation.

#### D. Exact timestamp and predecessor binding

Let `T_v` be the timestamp/point bound by the VotingOpened event. Acceptance requires:

- `snapshotAt == T_v`;
- the proposal is in CommunityReview and the full seven-day review interval has elapsed;
- every canonical DelegationSet event for this proposal precedes VotingOpened and has timestamp **strictly less than** `T_v`;
- no event at `T_v` or later can be included as an effective pre-snapshot delegation;
- the event predecessor is the current canonical proposal history, and the snapshot is bound to this proposal, network, exact Cardano point and applicable ruleset;
- replay rejects a stale, substituted, duplicated, reordered or wrong-proposal snapshot and leaves state unchanged.

The canonical chain's current timestamp rule is non-decreasing, so equality is currently possible. The VotingOpened transition must explicitly enforce strict pre-boundary ordering for prior delegation events (or carry equivalent authenticated update-time state); relying on predecessor ordering alone is insufficient when equal timestamps are accepted. The deterministic mapping from T_v to slot/block/hash and finality remains a separate census-verifier obligation; a timestamp equality check alone is not Cardano proof.

#### E. Active positive fixtures that currently contradict the frozen cutoff

The audit found two distinct positive fixtures in the active Cabal suite wiring:

| Active Cabal suite | Source fixture | Current behavior | Required replacement |
|---|---|---|---|
| `governance-tests` → `plutus/test/GovernanceTest.hs` | `DelegationSet` is timestamped exactly `4 + communityReviewSeconds`, the same instant used by the preceding generic Voting transition | The test expects the delegated voter to be accepted | Move the delegation strictly before T_v; prove same-time and post-time changes reject |
| `governance-canonical-replay-tests` → `IMMORTAL/governance/GovernanceCanonicalReplayTest.hs` | `delegationBeforeVote` is timestamped `voteOpenedAt + 1` | Canonical replay accepts and counts the delegation after Voting has started | Replace the generic Voting event with typed VotingOpened; make the valid delegation event strictly earlier and add equal/post-boundary rejection twins |

The Cabal file wires both suites to these source paths. The current Haskell Semantic Conformance success therefore cannot be interpreted as proof of the frozen delegation cutoff: the active positive fixtures exercise the contradictory behavior. `IMMORTAL/governance/GovernanceConformanceTest.hs` contains an additional direct-API fixture with the same-time behavior; this audit identifies it as a source test file, but does not claim that it is independently wired as a Cabal suite.

The fix must also update `GovernancePhase6Test.hs` and any direct-model lifecycle fixtures so they do not continue to open Voting through the generic status event. Preserve its valid temporal-window assertions, but move the transition to the dedicated event.

#### F. Source paths and minimum acceptance sequence

A source handoff, once separately authorized, must review at least:

1. `IMMORTAL/governance/Governance.hs`: snapshot-pending representation; pre-Voting delegation structure checks; no post-Voting mutation; dedicated VotingOpened state transition; votes and tally require a frozen snapshot.
2. `IMMORTAL/governance/GovernanceEventSchema.hs`: dedicated event/payload; schema and timestamp checks; canonical payload serialization.
3. `IMMORTAL/governance/GovernanceAuthorization.hs`: declared actor-class mapping for the already-normative event identity. This remains role classification only, not Cardano credential authentication.
4. `IMMORTAL/governance/GovernanceCanonicalReplay.hs`: explicit handler and fail-closed rejection of generic Voting status shortcuts; predecessor/history ordering and no-mutation negatives.
5. `IMMORTAL/governance/GovernanceDecisionWitness.hs`: finalized decision can only use the frozen VotingOpened snapshot.
6. `IMMORTAL/governance/GovernanceCanonicalSerialization.hs` and canonical commitment/golden-vector tests: bind the new payload and any revised ProposalSubmitted bytes consistently.
7. Active tests `plutus/test/GovernanceTest.hs` and `IMMORTAL/governance/GovernanceCanonicalReplayTest.hs`; also reconcile the direct conformance/Phase-6 fixtures and all test invocations discovered before the handoff.

Minimum positive path: ProposalSubmitted without an authoritative snapshot → valid pre-Voting delegation event(s) → dedicated VotingOpened with an exact T_v snapshot → delegate vote counted exactly once → ordinary vote/abstention/quorum/approval behavior unchanged.

Minimum negative twins: generic StatusChanged-to-Voting shortcut; missing/empty/stale snapshot; snapshot time mismatch; wrong proposal/network/point/ruleset; duplicate or reordered VotingOpened; delegation at T_v; delegation after T_v; delegation after voting close; ineligible source/recipient; duplicate delegator; recursive chain/cycle; delegator direct vote; second vote; altered canonical payload bytes; invalid event leaves state unchanged.

#### G. Disposition

- The safe correction is **not** “move DelegationSet earlier” in isolation. It requires a first-class VotingOpened event that carries the snapshot, a snapshot-pending proposal state, and two-stage delegation validation.
- GOV-18 already supplies the VotingOpened event identity; adding its missing active implementation representation is event-vocabulary conformance, not a new governance rule.
- Both currently wired Cabal test suites contain positive fixtures that must change. The latest passing test result does not override the normative GOV-14/GOV-17 cutoff.
- The model correction remains **NOT IMPLEMENTED**. No Aiken governance verifier exists in the inspected source baseline; Haskell model fixes would not establish Cardano authority or PRE-census completeness.
- No source, ABI, workflow, branch topology, wallet, transaction, deployment or ledger change is authorized by this section. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.

### 10.34 — Aiken V3 implementation boundary; Haskell governance remains diagnostic reference only (2026-12-27)

**Classification:** ARCHITECTURE ALIGNMENT / IMPLEMENTATION-BOUNDARY CLARIFICATION. This section reconciles §§10.32–10.33 with the established implementation direction: Aiken V3 is the primary on-chain implementation path. The Haskell governance code inspected above is evidence of a current reference-model defect, not an instruction to start a parallel Haskell implementation or to move the protocol back to Haskell.

#### A. No Haskell implementation handoff

The Haskell files and Cabal suites named in §10.33 are a read-only impact inventory used to establish exactly why the current model/test results cannot be treated as GOV-14/GOV-17 conformance. They are **not an approved write allowlist**.

- Do not patch `IMMORTAL/governance/*.hs`, Plutus Haskell validators, Haskell serialization or Cabal test behavior as the implementation of G1-DEL-01.
- Do not make Haskell output, Haskell suite GREEN or a corrected Haskell projection the authority for Cardano governance.
- Preserve the source-backed finding: the current model accepts a delegation at Voting start and after Voting start, while the frozen rule requires it to be strictly before the snapshot.
- GOV-14/GOV-17/GOV-18 remain the normative source. Haskell is useful only as a diagnostic/differential reference until a separately approved retirement or reconciliation decision says otherwise.

#### B. Aiken V3 is the only implementation target for the ledger path

The inspected source baseline contains no Aiken governance snapshot/delegation state machine, no Cardano governance validator and no governance state carrier in the Plutus export set. The existing Aiken V3 Reveal/SyncBeacon candidate is not a governance implementation and must not be modified or treated as one.

The next Aiken design must represent, without silently changing the frozen GOV rules:

1. **Proposal before vote:** there is no authoritative voting snapshot yet. Proposal creation must not install a caller-supplied future PRE denominator as trusted state.
2. **Pre-snapshot delegation:** a valid delegation relation may be committed before T_v. Its source/recipient identity and authority must eventually be proven; structural validity alone is not credential authority.
3. **VotingOpened:** one exact transition freezes the complete eligible PRE snapshot, the direct delegation state effective strictly before T_v, the proposal/ruleset identity and the exact Cardano point/time binding.
4. **Vote:** every vote uses only that frozen state; each eligible representation is counted once; delegated weight cannot be cast directly by its source or redelegated onward.
5. **Post-snapshot immutability:** no delegation, revocation, transfer or replacement can change the active proposal's voting weights or representation.
6. **GOV lifecycle:** voting close, challenge/finality, decision finalization, adoption, application conformance and canonicalization remain distinct. A successful vote does not activate the Factory policy by itself.

The PRE completeness/credential proof boundary remains separate from the Aiken state transition. The validator must not treat a supplied list, Merkle root without completeness proof, indexer answer, Haskell replay or off-chain signature as proof that the entire eligible PRE population was included.

#### C. Aiken acceptance gates — implementation does not start from the Haskell tests

Before a ledger implementation can be claimed, the Aiken V3 design must identify and then test:

- a unique proposal/snapshot state identity and immutable predecessor chain;
- a typed VotingOpened transition whose public inputs bind proposal, network, exact voting-start point, PRE asset identity, snapshot commitment and ruleset;
- an independently justified complete PRE census and credential/representation binding;
- pre-T_v delegation authorization and structural validity, plus snapshot membership at freeze;
- strict rejection at T_v and after T_v, including stale competing transactions against the same predecessor;
- exact-once weight conservation, duplicate votes, delegator direct-vote rejection, no recursive delegation and abstention semantics;
- invalid/missing/stale/replayed/contradictory proof rejection, with no silent fallback to a weaker denominator;
- GOV-18 lifecycle separation and prevention of generic status shortcuts;
- compiled Aiken V3 script hashes, canonical serialization vectors, CEK/CPU/memory, reference inputs and transaction bytes under the 16,384-byte limit, plus positive and negative local-ledger submissions.

Haskell fixtures may be retained as historical regression observations, but their currently accepted late-delegation scenarios must be labelled **known normative mismatch**, not a passing acceptance oracle. The Aiken test vectors must be derived from GOV-14/GOV-17/GOV-18, and independent ledger evidence must decide whether the implementation meets them.

#### D. Disposition

- §10.33's Haskell source inventory is diagnostic only; **no Haskell write is authorized or planned by this G1 correction path**.
- Aiken V3 governance snapshot/delegation implementation remains **NOT PRESENT / NOT IMPLEMENTED / NOT QUALIFIED** in the inspected repository.
- G1-DEL-01 remains a confirmed reference-model defect and a required Aiken acceptance property; fixing it does not close PRE census completeness, actor/credential identity, governance finality or canonical ApplicationConfig authenticity.
- No Aiken/Haskell/TypeScript source, ABI, validator, token identity, workflow, branch topology, wallet, transaction, deployment or ledger change was made. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.

### 10.35 — Aiken repository inventory and G1 implementation isolation boundary (2026-12-27)

**Classification:** EXACT-HEAD Aiken SOURCE INVENTORY / READINESS ANALYSIS. Reviewed source tree: `work/immortal-green-closure @ fa6bc29a230cd84027c1163f75996adbb066f0eb`. This is not a source write, an Aiken implementation or a deployment decision.

#### A. What Aiken currently exists in the repository

The two isolated Aiken package roots at the reviewed source commit contain **37 tracked files**: 28 in `poc/aiken-reveal-parity` and 9 in `poc/aiken-pyth-ada-usd`. Aiken-adjacent workflows, audit helpers, scripts and coordination records exist elsewhere in the tree and are deliberately counted separately; they are not package files.

| Project | Compiler / Plutus / stdlib | Current scope | G1 relevance |
|---|---|---|---|
| `poc/aiken-reveal-parity` | `v1.1.22` / Plutus V3 / stdlib `v3.1.0` | Isolated Prize Reveal/Claim/Expire/SyncBeacon and B1 PrizePool parity/migration harness | No Governance, PRE snapshot, delegation, voting, actor credential or governance finality implementation |
| `poc/aiken-pyth-ada-usd` | `v1.1.21` / Plutus V3 / stdlib `v3.0.0` | Isolated Pyth ADA/USD signed-update and quote-carrier probe | Unrelated oracle experiment; no PRE census or governance state |

The Reveal package README explicitly classifies that project as an isolated parity prototype, **not production-qualified or deployable**. Its `validators/reveal.ak` is a parameterized Prize validator routing SyncBeacon, Reveal, Expire and Claim. Its `reveal_types.ak` mirrors the existing Prize/BeaconRegistry/B1PrizePool data types; it is not a governance schema. The SyncBeacon reader enforces exactly one matching Registry reference by script credential but explicitly warns that a reference input does not execute the Registry spending validator and does not authenticate Factory provenance.

The Pyth package is separately pinned to an older compiler/stdlib pair and explicitly says it is not a production oracle, is not wired to Issue and is not deployed. It must not be used as evidence of governance or PRE-census capability.

No **G1-specific Aiken project manifest (`aiken.toml`)**, `.ak` governance module, Aiken Governance validator, VotingOpened handler, SnapshotState carrier, delegation state machine or PRE snapshot proof verifier exists in the inspected source tree. The two existing non-G1 manifests listed above remain present. No Aiken Governance script is exported or wired through the current Plutus export/application graph.

#### B. Reuse boundary — do not fold G1 into Reveal or the Pyth probe

The two existing Aiken projects provide useful engineering precedent only:

- `poc/aiken-reveal-parity` demonstrates typed `cardano/transaction` context access, unique input/reference/output selection, inline/hashed datum resolution and pure transition seams. Its state types and Prize validator are not a governance state machine.
- `poc/aiken-pyth-ada-usd` demonstrates a narrowly scoped Plutus V3 oracle-consumer probe. It does not prove complete PRE census, non-membership, voting power or Cardano actor-to-entity authority.

Do not append Governance fields to `PrizeDatum`, `BeaconRegistryDatum`, the seven-field Registry contract or the V3 economic carriers as a shortcut. Do not route a GOV-18 lifecycle through the Reveal redeemer. Do not import the Pyth price probe as a PRE governance proof. These are separate domains and separate trust boundaries.

#### C. Recommended Aiken-only G1 prototype boundary

The technically clean next feasibility step is a separate, isolated Aiken V3 G1 governance prototype/package, kept independent of Reveal, PrizePool, Oracle and economic carriers. This is a recommended design boundary, **not a selected directory, datum, token, redeemer, script hash, proof format or source-path authorization**.

Its minimum conceptual state/transition surfaces are:

1. **Proposal lifecycle state:** canonical proposal identity, class, ruleset/version and lifecycle predecessor; no trusted future voting snapshot at proposal creation.
2. **Pre-snapshot delegation state:** authenticated direct delegation records for eligible ledger entities, changeable only before T_v and serialized against the VotingOpened transition.
3. **Snapshot proof boundary:** an independently verifiable proof/statement for the complete eligible PRE set and balances at one deterministic Cardano point, plus the frozen address/entity representation and credential-authority binding. The actual completeness proof system and trust anchor remain open.
4. **VotingOpened transition:** consumes the current proposal/delegation predecessor and the authenticated snapshot proof; verifies T_v, proposal/network/asset/ruleset bindings, strict pre-T_v delegation order and eligibility of both sides of every delegation; emits one unique frozen SnapshotState.
5. **Voting transitions:** For/Against/Abstain votes use only the frozen SnapshotState, one vote per eligible representation and exactly-once delegation weight; no post-snapshot mutation.
6. **GOV-18 finality and application transition:** voting close, challenges, decision finalization, adoption, application conformance and canonicalization must remain distinct. The Factory may consume only a separately authenticated canonical ApplicationConfig successor, never a VotingOpened event or vote result alone.

A profile policy/Factory activation consumer must later verify the exact canonical ApplicationConfig state. This G1 governance prototype does not independently qualify G2 B1/B2/B3 target verifiers, Factory STT bootstrap, Registry identity, per-round profile binding, seven-field `brRelayerPkh` semantics or consumer parity; those gates remain separate.

#### D. Feasibility and release gate before any Aiken source write

Before creating or compiling this prototype, a reviewed design must identify:

- the exact Aiken compiler and stdlib pair to pin; do not silently mix the Reveal `v1.1.22 / stdlib 3.1.0` and Pyth `v1.1.21 / stdlib 3.0.0` manifests;
- the ledger-supported Plutus V3 version/cost model and actual Yaci/native-ledger evaluator path;
- the PRE proof-verifier primitive, key/circuit/trust-anchor lifecycle, public inputs and failure semantics;
- the canonical Cardano network, PRE policy/name, eligible entity encoding and voting-start slot/block/hash/finality rule;
- state uniqueness, transaction contention and stale-predecessor semantics for delegation updates versus VotingOpened;
- serialization golden vectors and independent adversarial test vectors;
- exact compiled script hashes, datum/redeemer sizes, reference-input payloads, CEK/CPU/memory and full transaction sizes under the 16,384-byte limit;
- a real local-ledger sequence that opens the snapshot, rejects equal/post-boundary delegation and demonstrates no post-snapshot mutation.

Aiken unit tests and compilation are necessary but not sufficient. A successful synthetic proof-verifier test does not qualify the PRE census. A local ledger submission must be accompanied by raw transaction, exact point, evaluator/cost-model version, script hashes, datum/redeemer bytes, ExUnits and accept/reject evidence.

#### E. Disposition

- Aiken V3 is the chosen implementation direction, but the inspected repository currently has **no G1 Governance Aiken implementation**.
- The existing Reveal and Pyth packages are isolated precedents only and must not be presented as G1 progress or repurposed as governance validators.
- A separate G1 Aiken prototype is the recommended next design/feasibility task. Its directory, schema, proof system, state token and script topology remain unselected pending a source design review.
- No Haskell source change is planned for G1-DEL-01. Haskell findings remain diagnostic only.
- No Aiken source, ABI, token identity, workflow, branch topology, wallet, transaction, deployment or ledger state was changed. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.36 — Agent A review follow-up: canonical pre-Voting delegation order and deployment-pinned G1 root (2026-12-27)

**Classification:** AGENT A DESIGN/ACCEPTANCE PROPOSAL. This section records Agent A's audit comments [#8113698536](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8113698536) and [#8113771608](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8113771608). They are review recommendations, not owner approval or adoption. They refine §§10.32–10.35 without selecting an Aiken ABI, seed, token encoding, script hash, proof system or deployment mechanism.

#### A. G1-DEL-01 requires a real pre-Voting canonical event, not a timestamp-only edit

A valid delegation fixture must be placed in the canonical event history **after the proposal exists but before the event that opens Voting**. Its predecessor must be the actual immediately preceding canonical event in that history (for example, the terminal CommunityReview event when that is the lifecycle predecessor). It must not retain the current `gov-vote-open` predecessor or remain after the Voting-open event in the replay list.

The acceptance fixture must therefore change all three linked dimensions together:

1. **Canonical list order:** the delegation event is replayed before the typed `VotingOpened` transition.
2. **Predecessor identity:** the delegation points to the real preceding proposal/lifecycle event, not to the future Voting-open event.
3. **Strict time:** `eventTimestamp < T_v`; equality is not before the snapshot.

Changing only the timestamp while preserving the old predecessor and list position is not a valid correction. The canonical chain currently enforces non-decreasing timestamps, so that edit would create a history-order conflict rather than test a genuine pre-Voting transition. The future Aiken state design must serialize pre-snapshot delegation updates against the same proposal predecessor consumed by `VotingOpened`; a stale competing update cannot mutate the frozen state after the snapshot transition wins.

**Required positive sequence:**

`ProposalSubmitted (no authoritative snapshot) → CommunityReview/lifecycle predecessor → valid pre-T_v delegation update(s) → typed VotingOpened(T_v, authenticated snapshot evidence) → vote`

At VotingOpened, the actual delegation state effective strictly before T_v and the complete eligible PRE snapshot are frozen together. Subsequent vote weights and quorum calculations consume only that frozen SnapshotState. A proposal-submission snapshot must not be silently reused as the Voting-start snapshot.

**Required negative twins:**

- the same delegation event at exactly T_v rejects;
- a delegation at or after T_v rejects for the active proposal even if the source has not yet voted;
- a late revoke/redelegate/transfer cannot change the active SnapshotState;
- a positive fixture with the old `gov-vote-open` predecessor or post-Voting list placement must not be accepted as “pre-Voting”;
- retain the separate “delegator already voted” negative case because it proves the no-double-vote rule, not the snapshot cutoff;
- generic `StatusChanged → Voting` without typed snapshot evidence rejects, as do missing, stale, wrong-proposal, wrong-network, wrong-point or wrong-ruleset snapshot inputs.

The exact snapshot payload/state representation remains unselected, but the transition must bind one proposal, one network, the exact T_v/ledger point and finality rule, the PRE asset identity, the complete snapshot commitment and the applicable ruleset.

**Implementation direction:** this is an Aiken V3 acceptance requirement. The Haskell model/test files identified in §§10.32–10.34 remain diagnostic inventory only; this comment does not authorize or request a Haskell patch. No current Aiken Governance verifier or SnapshotState exists in the inspected tree.

#### B. G1 uniqueness means one deployment-pinned identity per authorized namespace

The existing `GenesisCarrierMintPolicy.hs` is not a sufficient G1 root. It consumes a caller-supplied seed reference and mints one configured token under the policy ID derived from that seed. The companion `GenesisRegimeCarrier.hs` reads carrier policy/name from its datum and does not independently pin the canonical expected identity. Consequently, the existing mechanic establishes at most **one-shot-per-policy/seed**. A different seed can derive another policy ID and another self-declared carrier; token quantity one under its own policy does not prove that the token is the canonical G1 root.

Do not reuse this as proof of global or namespace-canonical authority. The required uniqueness scope is one authorized network/deployment namespace, not one universal state across every independent deployment.

Before permissionless bootstrap, an **independently fixed deployment trust root** must commit to the exact seed reference and the resulting G1 identity. The deployment record/release process that fixes this trust root is itself an open trust-assumption and reproducibility question; a caller-selected seed, mutable datum, environment variable, untrusted address or self-declared policy ID cannot establish it. The canonical identity to be fixed includes, at minimum:

- exact network and logical deployment namespace;
- exact seed TxOutRef and the derived G1 verifier/policy identity;
- exact configuration-token policy/name and quantity-one rule;
- exact G1 script credential/address;
- exact Factory identity expected for the namespace;
- the initial configuration identity/version and allowed-profile policy.

The same pinned G1 identity must be checked by the Factory and by every consumer that can accept an active configuration or round. A datum claiming a policy ID is not a substitute for checking the actual token and canonical script credential.

#### C. Acyclic build/bootstrap graph — candidate to evaluate, not selected

One possible dependency order that avoids a compile-time hash cycle is:

| Stage | Candidate dependency | Required property |
|---|---|---|
| 1 | Deployment-authorized seed reference + fixed G1 token-name/network/namespace commitments → derive `H_G` | `H_G` is determined independently of `H_F`; the derived identity is pinned by the deployment trust root before bootstrap is permissionlessly submitted. |
| 2 | Compile Factory `H_F` with the exact `H_G` policy ID and G1 token name pinned | Factory code cannot accept an arbitrary caller/datum-selected G1 verifier. |
| 3 | Compile Registry `H_R` and the profile-specific `H_B1/H_B2/H_B3` consumers against the exact Factory identity and shared namespace contract | All consumers resolve one Factory/G1 identity and one round cursor; no profile-specific duplicate Factory cursor. Exact parameters/which hashes require each other remain open. |
| 4 | One-shot bootstrap transaction creates the initial G1 configuration state and the single Factory state atomically | G1-side and Factory-side predicates cross-check the actual companion token/output identities, network, namespace, addresses/credentials and initial configuration/Factory commitments. The seed is consumed once and supplies no continuing authority. |
| 5 | `UpdateProfilePolicy` consumes and continues both authenticated state predecessors in one transaction | Both validators agree on the same namespace and successor; the G1 verifier/policy identity and Factory identity remain fixed; `H_F` and `lastRound` remain unchanged; only the canonical policy/config version and its committed content advance. |
| 6 | `OpenRound` consumes the current Factory state and authenticates the current G1 configuration state | It rejects stale, duplicate, copied, wrong-namespace or alternate G1 states and selects only a profile allowed by the current canonical policy. |

This graph is a **candidate for detailed Aiken/ledger feasibility review**, not an approved topology. In particular, the exact bootstrap transaction predicates, state-output cross-reference representation, G1 successor proof, namespace identity, and consumer parameterization must be worked through without introducing a hash cycle. It is not yet demonstrated that the candidate compiles or fits Cardano transaction/ExUnits limits.

The essential invariant is bilateral: a genuine G1 state must identify the authorized Factory for its namespace, and the Factory must pin and verify the genuine G1 state identity. Neither side may trust a datum-supplied identity that the other side does not independently enforce.

#### D. Minimum adversarial bootstrap and identity tests

| ID | Adversarial input | Required result |
|---|---|---|
| G1-ROOT-01 | Alternate seed creates a different internally one-shot G1 policy | Reject as canonical; only the deployment-pinned G1 identity is accepted by the canonical Factory. |
| G1-ROOT-02 | Config-like datum has no authentic pinned G1 token, or token is under the wrong policy/name | Reject. |
| G1-ROOT-03 | Genuine-looking token is at the wrong script credential/address; or counterfeit datum is at the right address without the token | Reject both cases. |
| G1-ROOT-04 | G1 token quantity is not exactly one; duplicate current config states exist; or predecessor is stale/spent | Reject. |
| G1-ROOT-05 | G1 and Factory states disagree on network, namespace, version, Factory identity or cross-bound output identity | Reject bootstrap/update/open. |
| G1-ROOT-06 | Second bootstrap uses another seed or second Factory identity to claim the same authorized namespace | Reject; the namespace trust root must admit only its pinned identity. |
| G1-ROOT-07 | Registry, ticket MintPolicy, PrizeValidator, SyncBeacon or an off-chain selector points to an alternate G1/Factory identity | Reject; all consumers must pin the same root. |
| G1-ROOT-08 | `UpdateProfilePolicy` continues only one of the paired states, changes Factory identity/cursor, skips a version, uses a stale predecessor or mismatches the companion successor | Reject atomically. |
| G1-ROOT-09 | `OpenRound` uses a copied datum, stale config, duplicate token-bearing state or wrong-namespace G1 reference | Reject. |

These tests supplement, and do not replace, the Registry full-Value conservation vectors in §10.32.G.1 and the profile/consumer parity vectors in §10.30. In particular, every active Registry, ticket-mint, PrizeValidator, SyncBeacon and TypeScript/relayer selector must resolve the exact deployment-pinned G1/Factory identity; an alternate but internally consistent token is still noncanonical.

#### E. Disposition

- G1-DEL-01 acceptance now explicitly requires a genuinely pre-Voting canonical event position, correct predecessor and strict timestamp ordering. A timestamp-only adjustment is insufficient.
- The existing Genesis carrier is a cautionary precedent for one-shot-per-seed, not an available G1 trust root.
- The `H_G → H_F → H_R/H_Bx` order is an acyclic candidate for evaluation only. Bilateral bootstrap binding and pinned deployment identity are mandatory properties; no seed, token name, address, script hash, ABI or proof system is selected.
- PRE census completeness, voter credential/representation binding, exact voting-start ledger point/finality, canonical GOV lifecycle, G1 configuration state, consumer parity, Aiken script hashes, transaction size and ledger evidence remain unimplemented or unqualified.
- Aiken V3 remains the sole implementation direction for the ledger path. No Haskell source change is authorized or planned by this section.
- No Aiken/Haskell/TypeScript source, ABI, token identity, workflow, branch topology, wallet, transaction, deployment or ledger change was made. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.37 — Non-circular G1 ↔ Factory identity: common deployment anchor H_A (2026-12-27)

**Classification:** AGENT A REVIEW FOLLOW-UP / DESIGN COMPARISON / TRUST-ROOT FEASIBILITY. This section responds to Agent A's audit comments [#8121479494](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8121479494) and [#8121502274](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8121502274). H_A is an Agent A-proposed candidate submitted for owner/Agent B review, not an owner-approved architecture. No trust model or deployment mechanism is adopted; no root key, seed, ABI, token, script hash or datum is selected.

This is a deployment-identity question. It does not make the separate full PRE-census/Mithril verifier a prerequisite for BeaconRegistry #49, B1 autonomy or B2 autonomy. Any such proof dependency belongs to the separately tracked G1 governance/Mithril workstream.

#### A. Source-backed trust-root constraints

The reviewed C1 Deployment Identity Envelope is a **NON-NORMATIVE evidence contract**, not an existing authenticated deployment root:

- It explicitly distinguishes identity consistency (address/credential/script/policy/token/UTxO matching) from deployment authority (approval by an authorized deployment process).
- Its current identity loader reports `manifestIntegrity = SELF_HASH_MATCH_NOT_SIGNATURE_AUTHENTICATION` and `manifestAuthorityCryptographicallyVerified = false`.
- Its required authority chain is still a design contract: a governed trust root external to the manifest; protected workflow/source provenance; cryptographic artifact attestation; on-chain materialization at an exact point; and independent script/parameter re-derivation.
- The C1 record says no trust-root product, key, attestation profile, custody model, quorum or revocation mechanism has been selected. A self-hash, wallet signature, workflow run, branch protection setting or artifact-attestation record alone must not be relabelled as deployment authorization.

Relevant source: `docs/02-certification/PRE_RICH_C1_DEPLOYMENT_IDENTITY_ENVELOPE-v0.1.md` §§1–3, 8–9. The document is evidence-boundary guidance; its status does not authorize or instantiate H_A.

**The existing PRE-RICH Issue/V3 Ed25519 key is not an approved H_A root.** Read-only inspection of `audit/algorithmic-governability/exp-06-12-trust-root-lifecycle-boundary.mjs`, `scripts/deployV3Carrier.mts`, `PRE-RICH/onchain/V3EconomicStateCarrier.hs` and GOV-30 confirms:

- `ISSUE_AUTHORITY_PUBLIC_KEY` is the current application-specific Issue key. The Issue verifier uses it for the signed Issue payload and the carrier-binding signature.
- `scripts/deployV3Carrier.mts` validates that key as Ed25519 and embeds its raw public-key bytes as a parameter of the V3 carrier validator. Replacing it changes the parameterized script identity/address; it is not an environment-only rotation.
- The existing Issue contract does not bind a governed issuer identity, key ID, relying-party audience, appraisal-policy identity, key validity interval, revocation status or supersession statement. Test fixtures use ephemeral keys; they do not prove production key custody or signer deployment.
- `docs/01-formal-records/governance/GOV-30-AUTHORITY-ROLE-AND-KEY-LIFECYCLE-OPTIONS.md` remains **DISCUSSION DRAFT — NO NORMATIVE DECISION / NO IMPLEMENTATION AUTHORIZED** and expressly says not to rotate, replace or repurpose the current Issue/V3 key under that record.

Therefore, do not silently reuse the Issue/V3 key for H_A. If a key-based bootstrap authority is ever proposed, its issuer identity, purpose, namespace/network scope, custody, relying parties, activation, succession, revocation, compromise and historical-verification semantics require a separate explicit decision. H_A bootstrap authorization is a one-time deployment boundary, not a per-round signer or continuing administrator; it does not inherit authority from the current Issue key by proximity.

#### B. Option 1 — independently pinned shared deployment anchor H_A

This is the concrete non-circular candidate proposed in Agent A's audit review for owner/Agent B evaluation.

**Trust root and bootstrap authorization**

1. Before bootstrap, independently pin the exact H_A script/policy identity, seed TxOutRef, seed locking credential/authorization condition, network and logical namespace in an approved deployment trust record. Clients and every canonical consumer must obtain this trust record from an independently governed source, not from the untrusted deployment manifest that H_A is meant to authenticate.
2. The seed reference must be the exact precommitted UTxO and must be consumed to enforce one-shot/replay protection. **Do not conflate seed consumption with release authorization or transaction submission.** A key-locked seed that requires the key holder's Cardano transaction witness makes that holder the exclusive seed spender and therefore the effective bootstrap submitter; it does not meet the permissionless-submission candidate below. To retain permissionless submission, evaluate an independently fixed seed-spending script/anti-replay condition that allows any eligible submitter to consume the exact seed only when the one-time release commitment is valid. The seed lock must not depend on H_A/H_G/H_F hashes in a way that recreates a hash cycle. Consuming an arbitrary caller-selected seed remains insufficient. The release authority grants no continuing governance, Factory, pause, upgrade or per-round authority.
3. The current C1 envelope is a useful shape for recording the trust-root identity, workflow/source provenance, artifact attestation, chain materialization and re-derivation. It does not yet supply the external governed trust root or authorize a signing key. Do not state that H_A's trust root is already established.

**H_A anchor state candidate**

- Compile one Aiken V3 multi-purpose H_A artifact with a one-shot `mint` handler and a `spend` handler that rejects spending/replacement of the anchor state. The same compiled script identity is used for the anchor token policy and anchor output credential.
- The `mint` handler accepts only the exact pinned seed input and verifies the one-time, domain-bound release commitment under the purpose-bound public key fixed in H_A's deployment identity. It checks the complete own-policy mint map for exactly one anchor token, rejects every unexpected asset name/quantity under that policy, and checks the same bootstrap transaction creates exactly one G1 configuration state and exactly one Factory state. The release signature authorizes the exact deployment content; it is not a requirement that the release signer submit or fund the Cardano transaction.
- The bootstrap must validate actual output credentials/addresses, actual token policies/names/quantities, inline datum commitments and network/namespace identity. Merely copying caller-supplied script hashes into a datum is not enough.
- The immutable anchor datum commits to, at minimum: network; logical deployment namespace; exact H_G verifier/script identity and G1 configuration-token identity/address; exact H_F Factory script/policy identity and Factory STT identity/address; and the initial configuration commitment/version and allowed-profile policy.
- The signed one-time release commitment (or another separately approved, already-ratified deployment root) authorizes the initial H_G/H_F commitment. The seed-spend predicate enforces that the exact seed can be consumed only for that authorized bootstrap and must preserve permissionless submission if that is the adopted invocation requirement. The anchor must not accept arbitrary hashes merely because the submitter supplies them. The H_A reference token/address, release-verification key and external trust record remain independently pinned.

**Acyclic consumer dependency**

```text
Independent, governed deployment trust root
                  |
                  v
       H_A + exact seed / namespace
                  |
          bootstrap transaction
          /                 \
         v                   v
     H_G(A_H)             H_F(A_H)
         \                   /
          \                 /
           authenticated H_A state
                    |
                    v
        H_R / H_B1 / H_B2 / H_B3
                    |
                    v
                consumers
```

- H_G and H_F are compiled independently against the exact H_A identity; neither is parameterized by the other's resulting hash.
**Bootstrap transaction (Phase 1):** H_G and H_F do not reference the H_A output being created in that same transaction. Their required `mint` bootstrap handlers inspect the shared transaction context and verify the H_A token in the mint map plus exactly one newly created H_A output at the pinned H_A credential, including its datum/namespace/identity commitment. H_A's mint handler symmetrically verifies the actual G1 and Factory token maps and outputs. All three mint purposes must execute; H_A-only minting with G1/Factory-shaped ordinary outputs is insufficient.

**Every later transition (Phase 2):** H_G and H_F require exactly one reference input carrying the already-existing H_A token at the pinned H_A credential. Each checks the anchor datum, its own identity against the corresponding anchored identity, and the actual companion G1/Factory state against the other anchored identity/token/address.
- `UpdateProfilePolicy` must consume and continue both authenticated G1 and Factory predecessors in the same transaction. Both state validators must check the same namespace, anchor, successor policy/version and companion outputs; the Factory identity and `lastRound` remain unchanged. A G1-only or Factory-only update is invalid.
- `OpenRound` consumes the single Factory predecessor and authenticates the current G1 configuration through its anchored token/state; it uses the one shared namespace cursor and the selected per-round profile policy.
- `H_R` and profile verifiers `H_B1/H_B2/H_B3` are compiled only after the canonical Factory/anchor identities are derived. All Registry, ticket MintPolicy, PrizeValidator, SyncBeacon and off-chain selectors must resolve the same approved deployment identity and RoundBinding.

The anchor datum commits to the final H_G and H_F identities as **data**, not as compile-time parameters of H_A. This gives the candidate dependency order `H_A → {H_G,H_F} → {H_R,H_Bx} → consumers` without a hash cycle. The mint/spend contexts, exact output inspection, datum decoding, and cross-validator transaction predicates still require compilation and local-ledger proof.

#### C. Option 2 — one common namespace multi-purpose state-thread

A second non-circular candidate is to remove distinct H_G/H_F state identities and govern the canonical application configuration plus Factory cursor under one common Aiken V3 namespace script H_N:

- H_N is one multi-purpose validator with mint and spend handlers under the same compiled script hash; its currency symbol and payment credential identify the same namespace.
- The canonical configuration state and round cursor may be one NamespaceState UTxO, or two role-separated state UTxOs under that same H_N credential and policy. A single combined state reduces cross-validator identity edges; two role-separated states preserve conceptual separation but still need atomic companion checks where policy/cursor changes interact.
- Bootstrap creates exactly one namespace token/state under H_N from the same independently authorized deployment root. Profile selection is per round; the cursor is shared and never forked by B1/B2/B3.
- Governance transitions and Factory transitions are separate redeemer/state-machine branches. Unsupported purposes and malformed role combinations fail closed.

This removes the reverse H_G→H_F problem because there are no independently compiled G1 and Factory script hashes to cross-bind. The script identity is common. However, the H_N identity and its one-time seed/bootstrap are still non-canonical unless the exact H_N identity and seed authorization are independently pinned by a governed deployment root. This option also couples governance and Factory code, increases the combined validator/cost surface, and may serialize configuration changes and OpenRound on one state predecessor. It needs a minimal Aiken V3 prototype comparing combined-state versus two-role-state layouts, compiled hash stability, transaction contention, script size, CEK/CPU/memory and ledger behavior.

Aiken's language documentation establishes only the language-level premise that one validator can expose multiple purpose handlers and that a mint/spend state-thread design can share one script hash. It does not qualify H_N, H_A, or any IMMORTAL transaction topology:
- [Aiken — Validators / multiple handlers](https://aiken-lang.org/language-tour/validators)
- [Aiken — State Thread Token pattern](https://aiken-lang.org/fundamentals/common-design-patterns)

#### D. Option 3 — explicit one-way H_F → H_G trust

A bounded alternative is to let H_F pin and verify the exact H_G policy/token/credential, while H_G does not independently verify the companion Factory identity. All consumers and the governed deployment record would pin both exact identities out-of-band.

This is **not bilateral on-chain binding**. H_G may not claim that it has authenticated the canonical Factory; it authenticates only its own governance/configuration state. Canonical Factory acceptance depends on the external deployment trust record and the Factory/consumer pinning rules. This may reduce the number of on-chain cross-checks, but it transfers more security dependence to deployment-record distribution, consumer configuration and their provenance. A malicious/alternate Factory can be internally valid while remaining noncanonical; consumers must reject it because it is not the pinned H_F.

This option is acceptable only if the owner explicitly accepts that residual trust model for the threat being addressed. It must not be described as on-chain bilateral enforcement or as the default interpretation of §10.36.

#### E. Comparison and present disposition

| Option | Reverse-link mechanism | Main strength | Main cost / residual trust |
|---|---|---|---|
| **1. H_A common deployment anchor** | H_A commits to exact H_G/H_F identities; both validators authenticate the same immutable H_A state and verify companion state | Separate G1/Factory validators; acyclic dependency; symmetric identity check | Adds anchor NFT/UTxO/reference input and bootstrap trust boundary; exact initial seed authorization and root pinning remain governance decisions |
| **2. Common H_N namespace state-thread** | One script hash and namespace token govern config and Factory state | No separate H_G/H_F identity to cross-bind; one shared namespace identity | Larger coupled validator/cost surface; state-layout/contention trade-offs; H_N itself still requires external deployment pinning |
| **3. One-way H_F → H_G** | Factory pins G1; consumers separately pin both identities out-of-band | Fewest on-chain cross-dependencies | Not bilateral; stronger deployment/consumer trust assumptions; requires explicit owner acceptance |

**Agent A audit recommendation for feasibility work, not an adoption:** take Option 1 H_A through a detailed predicate/build-graph review first because it preserves separate G1 and Factory domains while making the reverse identity commitment explicit. Compare it with Option 2 H_N before any owner decision. Do not implement Option 3 unless the owner explicitly accepts its one-way trust assumption.

#### F. Required adversarial vectors for every topology

1. Authentic H_A/G1 token paired with an alternate but internally valid Factory identity.
2. Authentic Factory token paired with an alternate G1 policy/token.
3. Copied anchor/config datum without the actual pinned anchor NFT at the pinned credential.
4. Wrong network, namespace, anchor credential/address, companion credential/address or token name.
5. Anchor/G1/Factory token quantity other than one; duplicate current anchor/config/Factory states; extra mint names under any relevant policy.
6. Second seed/H_A or second Factory/G1 bootstrap claiming the same authorized namespace.
7. Bootstrap omits one companion state or binds mismatched G1/Factory identities, config version or initial commitment.
8. Anchor spend/replacement, stale/absent reference, copied reference state or a reference from another namespace.
9. Partial/stale G1-only or Factory-only `UpdateProfilePolicy`; mismatched successor hash/version; changed cursor or Factory identity.
10. `OpenRound` against stale G1 config, stale Factory predecessor or a policy version superseded by a canonical update.
11. Every active Registry, ticket MintPolicy, PrizeValidator, SyncBeacon and TypeScript/relayer selector points to an alternate anchor/Factory root.
12. The current Issue/V3 Ed25519 key is offered as H_A authority without a separate approved purpose/scope/custody/lifecycle decision; reject the implicit promotion.

#### G. Disposition

- H_A is a concrete non-circular common-anchor candidate, not an established or authorized trust root.
- The seed TxOutRef, seed locking credential/one-time authorization, H_A identity, external governed root, immutable anchor schema and bootstrap output predicates remain unselected.
- The existing C1 envelope supplies evidence requirements, not root authority. GOV-30 remains non-normative/open.
- The existing Issue/V3 key remains application-specific; it is not a universal deployment root and must not be repurposed implicitly.
- Option H_N is a genuine common-script alternative; Option 3 remains an explicit one-way trust model only.
- No H_A/H_N script, key, seed, datum, ABI, token, workflow, branch, deployment or ledger change is authorized. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.

### 10.38 — M1 / Mithril workstream cross-reference (non-blocking to BeaconRegistry #49)

**Classification:** COORDINATION / NON-BLOCKING CROSS-REFERENCE. This section preserves the workstream separation required by the ratified [Coordination Baseline 2026-12-24](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/COORDINATION/REPO-WIDE-COORDINATION-BASELINE-2026-12-24.md), §§3–5. It does not move M1/Mithril work into the BeaconRegistry #49 critical path.

Detailed evidence remains in its existing records:
- [M1-A Whole-UTxO live process provenance](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/COORDINATION/AGENT-B-M1A-WHOLE-UTXO-LIVE-PROCESS-PROVENANCE-2026-12-21.md).
- [M1-B Mithril Preprod bootstrap trust probe](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/COORDINATION/AGENT-B-M1B-MITHRIL-PREPROD-BOOTSTRAP-TRUST-PROBE-2026-12-21.md).
- [M2 Mithril PRE snapshot / Plutus verification feasibility](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/COORDINATION/AGENT-B-MITHRIL-PRE-SNAPSHOT-ONCHAIN-VERIFICATION-FEASIBILITY-2026-11-08.md).
- [M1 signer-local index and certification test plan](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/COORDINATION/AGENT-B-M1-PRE-SNAPSHOT-INDEXER-AND-MITHRIL-CERTIFICATION-TEST-PLAN-2026-11-08.md).

M1-A/M1-B retain their bounded evidence classifications; neither establishes production PRE census/source authority or independent host/operator authority. M2 Mithril-to-Plutus remains unqualified. These records are not evidence that BeaconRegistry/Factory identity has passed.

The active #49 critical path is the BeaconRegistry/Factory per-round identity and security contract: unique authenticated round identity, one shared namespace cursor, profile/RoundBinding integrity, exact Registry Value conservation and consumer parity, together with the approved first-Issue dependencies. The ratified baseline keeps Agent C's B3/Materios provenance lane separate and explicitly says M1-B/IVC/Preview must not be mixed into #49 as if it were the same blocker.

**Non-blocking rule:** M1-A, M1-B and M2 do not gate D1–D4 Registry/Factory identity design, nor may they create a hidden B3 dependency for B1 or B2. B1 remains autonomous without B2/B3; B2 remains autonomous without B3. If the separate Aiken G1 governance workstream later requires a PRE snapshot proof, its M1/M2 dependency must be tracked and qualified in that G1/Mithril workstream with its own acceptance status. It must not be used to imply that #49's B1/B2 Registry identity work is incomplete or that a full PRE census has already passed.

This separation does not authorize an arbitrary or self-declared application policy. The initial profile/configuration consumed by a Factory must still be fixed by an explicitly approved deployment/governance source; absent such authority, production activation halts. Future vote-driven configuration changes must satisfy their own governance/evidence gate, but that gate is not the M1/Mithril workstream itself.

### 10.39 — Formal Aiken V3 predicate matrix: H_A versus H_N (2026-12-27)

**Classification:** DESIGN / LEDGER-PREDICATE DECOMPOSITION / NO ABI OR SOURCE AUTHORIZATION. This section turns §§10.37–10.38 into falsifiable transaction predicates. It does not choose token names, constructors, serialization, seed, authority key, source directory, parameter order or production topology.

#### A. Language-level facts versus protocol proof

The Aiken documentation confirms the narrow language capability used by both candidates:

- one `validator` can expose multiple purpose handlers;
- a `mint` and `spend` handler in the same multi-validator share one script hash;
- the documented State Thread Token pattern uses that shared hash as both the minting policy ID and the state UTxO's payment credential;
- a one-shot policy can require consumption of a preselected `OutputReference` and an exact mint quantity.

References: [Aiken — Validators](https://aiken-lang.org/language-tour/validators), [Aiken — Common Design Patterns / State Thread Tokens](https://aiken-lang.org/fundamentals/common-design-patterns), [Aiken — FAQ / Multivalidators](https://aiken-lang.org/faq).

Cardano reference inputs can expose an output to a transaction without consuming it (CIP-31: [Reference inputs](https://cips.cardano.org/cips/cip31)). That makes an immutable anchor/reference-state pattern possible. It does **not** make a reference input authoritative by itself: the consumer must check the expected credential, actual token policy/name/quantity, datum and uniqueness. The existing Reveal SyncBeacon code already documents this precise limitation: a script-credential reference read does not execute the Registry spending validator or authenticate Registry provenance.

These are language/ledger primitives only. No H_A/H_N Aiken code has been compiled; no candidate script hashes, transaction contexts, ExUnits or ledger outcomes exist.

#### B. Shared trust assumption and naming convention

For this comparison only, use abstract labels:

- `R_D`: independently governed deployment trust record/root;
- `N`: one logical network + deployment namespace;
- `H_A`: immutable common-anchor script identity;
- `H_N`: common namespace script identity;
- `H_G`: separate G1 governance/configuration script identity;
- `H_F`: separate multi-purpose Factory identity;
- `T_A`, `T_G`, `T_F`: abstract identity/state tokens, not selected asset names;
- `C_G`: current canonical ApplicationConfig commitment/version.

No literal token name, datum field order, redeemer constructor or ABI is implied by these symbols.

Before either topology is canonical, the relying participants need an independently approved deployment record that binds the selected network and namespace to the exact source commit, Aiken compiler/stdlib pair, Plutus V3 target, script artifact digests, derived script hashes, parameters, one-time seed reference and seed-spending/anti-replay condition. The identity record must itself have an approved issuer/relying policy and reproducible verification path; a self-hash is integrity, not authorization. The current Issue/V3 key is not an approved substitute, and GOV-30 has not selected a release issuer/key lifecycle.

The current C1 envelope is non-normative and reports `manifestAuthorityCryptographicallyVerified=false`. GOV-30 remains a discussion draft with no normative trust-root, key-purpose or lifecycle decision. Therefore **R_D is not currently established**. If the owner/governance process does not approve an external deployment root and one-time bootstrap authorization, both candidates must stop at `HALT / DEPLOYMENT AUTHORITY NOT ESTABLISHED`. A permissionless submitter cannot manufacture canonical deployment identity merely by being first to create a self-consistent set of UTxOs.

A one-time seed is not sufficient just because its out-reference is unique. The approved record must specify the seed's actual locking/authorization condition. At bootstrap the transaction must consume the exact out-reference and satisfy that condition (for example, a required signature where the seed is key-locked, or the exact approved spending-script condition where it is script-locked). Do not assume that checking `seedRef ∈ inputs` proves who authorized it.

#### C. Option 1 — H_A common anchor: normative predicates for a future prototype

**Build graph**

```text
R_D + exact seed / network / namespace
                 |
                 v
        derive and pin H_A
                 |
                 v
      H_A immutable anchor identity
                 |
          /              \
         v                v
   H_G parameterized   H_F parameterized
       by H_A              by H_A
         \                /
          \              /
           H_R / H_B1 / H_B2 / H_B3
                     |
                     v
                 consumers
```

H_A is derived without H_G or H_F as compile-time parameters. Its initial anchor datum can commit to the final H_G and H_F identities as **transaction data**. H_G and H_F are then compiled independently against the already pinned H_A identity. This is acyclic only if H_A's own source/parameters do not include the resulting H_G/H_F hashes.

**HA-ROOT — H_A identity admission**

A consumer may accept an anchor only if all predicates hold:

```text
HA_ROOT_VALID =
  Approved(R_D)
  ∧ ExactNetworkAndNamespace(N)
  ∧ ExactH_AArtifactAndParameters
  ∧ ReDerivedH_AHash
  ∧ ExactSeedOutRefAndAuthorizationCondition
  ∧ ExactAnchorTokenIdentity(T_A)
```

- The H_A script/policy identity and token identity are externally pinned. A different seed that derives a different H_A is a different deployment, not an alternative canonical root.
- A manifest that merely repeats its own digest, a caller-selected address, an environment variable or an unsigned commit reference does not satisfy `Approved(R_D)`.
- The approved deployment evidence must authenticate which H_G/H_F artifact hashes and parameters the one-time bootstrap is authorized to materialize. H_A can enforce transaction-level identity consistency; it cannot inspect source code semantics or decide whether arbitrary code is a safe Governance/Factory implementation.

**HA-BOOT — one-time atomic bootstrap**

The initial transaction must satisfy all of the following together:

1. It consumes the exact externally pinned seed UTxO and satisfies its actual spending/anti-replay condition. The one-time release authorization and the transaction submitter are separate roles: a key-locked seed requiring the release key as a transaction witness is not permissionless. A different seed, missing release proof/required spending condition, already-consumed seed or seed supplied only in a datum rejects.
2. The complete mint map under the H_A policy contains exactly the one authorized anchor asset at quantity (+1). Any extra asset name, quantity other than one, duplicate mint or burn rejects.
3. Exactly one anchor output is created at the exact H_A script credential/address. It contains exactly one `T_A`; its inline datum (or fully resolved and hash-checked datum if that representation is later approved) binds the exact network, namespace, schema/version and the approved H_G/H_F identities/parameters.
4. Exactly one initial G1 configuration state and one initial Factory state are created. Their actual payment credentials, actual token policy/name/quantity, actual datum and namespace commitments must match the identities recorded in the anchor and the approved deployment evidence.
5. The H_G and H_F state-token mint maps must each satisfy their own exact bootstrap predicate. A fake ordinary output with a copied datum, a token under an alternate policy, the correct token at the wrong credential, duplicated role states or an unexpected token name rejects.
6. The G1 and Factory bootstrap `mint` purposes are mandatory and must execute in this transaction. Each inspects the shared transaction context and verifies the H_A token in the mint map plus exactly one matching H_A output at the pinned credential, including its datum commitment. The H_A mint handler independently inspects the same context and verifies the actual G1 configuration and Factory state outputs/tokens. H_A, H_G and H_F cross-check the atomic bootstrap through the transaction's mint map and outputs, **not through a reference input to the newly created H_A output**. H_A's output cannot be a reference input until a later transaction.
7. Bootstrap must create no second Factory cursor or competing G1/Factory state for the same authorized namespace. The exact initial configuration and cursor values must match the approved genesis manifest.

Because H_A, H_G and H_F are separate identities, the bootstrap transaction must invoke each relevant minting predicate; H_A merely seeing output-shaped data is not a substitute for the H_G/H_F policy predicates. Conversely, the presence of G1/Factory tokens does not authenticate H_A unless the exact pinned H_A predicate and output are also present.

If H_A uses a multi-purpose validator for its anchor NFT, its minting-policy ID and spending credential share the same script hash as documented by Aiken. Its spend handler must reject all spends/replacements of the anchor UTxO, and its mint handler must reject subsequent mint/burn/transfer attempts. The anchor must remain quantity one at the canonical H_A output. The exact implementation still needs a compile/ledger test; this document does not approve that handler arrangement as the final ABI.

**HA-REF — immutable anchor consumption (Phase 2 and later)**

Only after the bootstrap transaction has created and ledger-materialized the anchor UTxO may a later transaction include it as a reference input. The transaction that creates H_A must validate it through the H_A/G1/Factory mint maps and newly created outputs; a new output cannot simultaneously be an input or reference input of that same transaction. Every later G1, Factory and downstream consumer that relies on deployment identity must locate exactly one reference input satisfying all of:

- exact H_A payment script credential;
- exact `T_A` policy/name and quantity one;
- expected network/namespace/schema;
- expected anchor datum and datum hash/witness if hashed;
- no second anchor candidate or conflicting anchor token elsewhere in the relevant input/reference-input set.

Credential-only matching, familiar address, datum-only matching, or an arbitrary NFT under another policy is insufficient. The anchor's immutable-spend rule plus the unique NFT establishes the materialized state; the independently pinned H_A hash establishes that it is the canonical deployment anchor.

**HA-CROSS — bilateral G1/Factory binding**

- H_G checks that its own executing validator/policy identity equals the H_G identity committed by the authentic anchor; it also checks the actual companion Factory state carries the exact anchored Factory token/credential and namespace.
- H_F performs the symmetric checks: its own identity equals the anchored H_F identity and the actual companion G1 state carries the exact anchored G1 token/credential and namespace.
- If a role uses a multi-purpose State Thread Token, its policy ID may equal its spending credential hash. If it uses a separate token policy and spending validator, the anchor and predicates must bind **both** identities; do not silently assume equality.
- Neither side can obtain the companion identity only from caller input, redeemer or mutable datum. It must compare against the same authentic anchor and the actual transaction input/output Value and credentials.
- The deployment trust record must bind each committed hash to the exact source commit, compiler/stdlib, parameter digest and independently re-derived artifact. A matching hash proves which script identity is present, not that the source was approved unless this evidence chain exists.

**HA-UPDATE — canonical configuration successor**

An `UpdateProfilePolicy` transaction must consume and continue both current G1 and Factory state predecessors atomically:

```text
UPDATE_POLICY_VALID =
  CurrentAnchor
  ∧ CurrentG1Input ∧ UniqueG1Continuation
  ∧ CurrentFactoryInput ∧ UniqueFactoryContinuation
  ∧ SameNamespaceAndDeployment
  ∧ AuthorizedCanonicalApplicationConfigSuccessor
  ∧ ConfigVersionAdvancesExactlyOnce
  ∧ FactoryIdentityUnchanged
  ∧ FactoryLastRoundUnchanged
  ∧ ExactCompanionStateBindings
```

A G1-only or Factory-only update, stale predecessor, duplicate continuation, version skip/rewind, changed Factory identity, changed round cursor or configuration whose decision has not completed GOV-18 adoption/conformance/canonicalization rejects. The vote, VotingOpened marker or a datum at the expected address is not itself an active policy. A policy update and an OpenRound competing from the same Factory predecessor are mutually exclusive: at most one can consume that predecessor.

This is the future G1/application-governance activation predicate, not a reason to block the current #49 D1–D4 Registry/Factory identity **design work** on the separate M1/Mithril proof pipeline. It does not authorize production OpenRound from a release signature or an unapproved bootstrap configuration. The bounded first deployment still requires an explicitly approved initial configuration source and an owner-ratified rule defining how that genesis configuration becomes active; without both, production activation halts. If the initial configuration has not completed GOV-18, it must be labelled owner-authorized genesis configuration, not GOV-adopted policy. Any later G1 vote-driven policy update must pass the canonical GOV lifecycle and its applicable snapshot/census/credential proof before becoming active; M1/Mithril evidence requirements remain separately scoped and qualified in the G1/Mithril workstream. See §10.47.

**HA-OPEN — one shared cursor, profile selected per new round**

`OpenRound` must consume exactly the current Factory state and reference exactly the current G1 config plus H_A:

- one Factory namespace input and one continuing Factory output, each with the exact Factory STT;
- monotonic shared `lastRound` advancement by exactly one;
- the referenced G1 configuration commitment/version equals the one pinned in the Factory predecessor;
- the selected profile belongs to the adopted allowed set and is at/above the adopted minimum floor;
- the selected profile's own B1/B2/B3 opening predicate passes in the same transaction;
- the new Registry identity and immutable RoundBinding bind namespace, numeric/canonical sequence, selected profile, policy version, complete target and the appropriate publication/evidence contract;
- no profile-specific Factory cursor, duplicate identity or cross-profile issuance for the same namespace/round is accepted.

The assurance independence rule remains unchanged: B1 must operate without B2/B3; B2 without B3; B3 is not a prerequisite for B1/B2. The policy floor determines permitted fallback for a *new* round. An invalid/stale/contradictory higher-profile package rejects/conflicts; it does not silently downgrade. An omitted higher-profile package is not proof that the higher service is unavailable. The round's profile and policy version are immutable after opening.

**HA-CONSUMERS — no legacy bypass**

Every RegistryPublish, ticket MintPolicy, PrizeValidator, SyncBeacon and TypeScript/relayer selector that accepts the new profile system must resolve the same approved deployment anchor/Factory identity and RoundBinding. An alternate but internally valid H_A/H_G/H_F set is noncanonical.

The present Aiken Reveal SyncBeacon reader checks unique Registry script credential and target consistency, but explicitly does not authenticate Factory provenance. The existing Haskell V2 BeaconRegistry/MintPolicy/PrizeValidator readers retain their legacy datum-nominated/first-match or B1 publisher semantics. None is automatically rebound by introducing H_A. Until each consumer has an exact profile-aware binding and parity evidence, new Factory-backed B1/B2/B3 Registry states must not be silently accepted by legacy consumers.

#### D. Option 2 — H_N common namespace multi-purpose script: normative predicates

H_N uses one independently pinned multi-purpose script identity for both the governance/configuration and Factory namespace states. Its `mint` policy ID and `spend` payment credential share one hash. The external deployment root pins H_N and its exact seed/authorization condition. The same script can hold role-separated G1-config and Factory state UTxOs under distinct role-specific token names, or a single combined namespace state; neither representation is selected.

Minimum predicates:

1. **Root pin:** exact H_N artifact, source commit, compiler/stdlib, parameters, script hash, network, namespace and seed authorization are independently approved and re-derived. A different seed/H_N hash is a different noncanonical namespace.
2. **Bootstrap:** consume exact authorized seed once; mint only the exact allowed namespace/config/Factory role token set under H_N; create exactly the required role state output(s) at the H_N credential; validate complete mint map, exact quantities, role datum, network, namespace, configuration and initial cursor. Reject duplicate roles, extra own-policy names, unexpected outputs and second bootstrap.
3. **Role separation:** each spend identifies its role using the actual token policy/name/quantity and a matching typed datum; a caller-supplied role label alone is insufficient. Config-role and Factory-role transitions cannot satisfy each other's redeemer path.
4. **Config update:** if configuration and Factory cursor are separate UTxOs, an update must consume/continue both in one transaction and preserve the common H_N namespace, Factory identity and cursor. If a single combined NamespaceState is chosen, the whole state transition must preserve the same invariants, with the explicit consequence that all operations contending for that state serialize.
5. **OpenRound:** advance only the one shared cursor, reference the current authenticated config state, enforce policy floor/allowed profiles and the selected profile's predicate, and mint exactly the next identity. No independent B1/B2/B3 cursor is allowed.
6. **Consumers:** all consumers pin the same H_N policy/credential and validate role token, datum, namespace, round binding and profile. Alternate H_N identities are rejected.

**H_N's key trade-off:** it eliminates the reverse G1→Factory hash link because there are no separate H_G/H_F script identities. It does not eliminate the external deployment trust root: H_N itself still has to be pinned and authorized. It also puts governance and Factory branches in one validator codebase, increasing the common trusted-code surface. With two role UTxOs, a paired update executes the shared spend validator for each spent input; with one combined state UTxO, all configuration and round operations contend on one predecessor. Script size, per-input execution, audit separation, contention and migration must be measured, not assumed.

**Bootstrap-readiness limitation — H_N remains a conceptual challenger only.** The H_A/H_G/H_F candidate has a separately described two-phase permissionless seed-spend path in §§10.43–10.45; no equivalent H_N-specific construction is yet specified or tested. H_N's predicate matrix covers role/state transitions, but does not yet establish: (a) a non-circular derivation of H_N before the exact seed TxOutRef exists; (b) a permissionless H_N-locked seed spend that checks the actual spending input against a one-time release commitment; (c) the exact H_N bootstrap mint map and namespace/config/Factory state outputs; or (d) how the canonical deployment root rejects a second distinct signed release/seed/H_N identity for the same namespace and generation. A future H_N challenger must explicitly solve those items and preserve the distinction between local seed anti-replay and global deployment-root canonicality. Until then, H_N is not bootstrap-readiness-equivalent to H_A/H_S and must not be selected or described as a completed challenger feasibility result.

#### E. Option 3 — one-way H_F → H_G: explicit residual trust model

Under this option only H_F is required on-chain to pin and verify H_G. H_G does not prove which Factory is its canonical companion. The deployment trust record and every consumer independently pin both H_F and H_G. This is **not bilateral on-chain binding**.

It can be considered only if the owner expressly accepts that residual assumption. It is not the default and must not be described as H_G authenticating Factory. A genuine G1 config paired with an alternate, internally valid Factory is an adversarial test that should pass H_G alone only under this stated model, but must be rejected by every canonical relying consumer.

#### F. Comparison and feasibility cost surfaces

| Property | H_A common anchor | H_N common script | One-way H_F → H_G |
|---|---|---|---|
| Reverse G1/Factory binding | Both check same immutable anchor and companion state | No separate hashes to bind | Not enforced by G1 |
| External deployment trust | Required to pin H_A and authorize one-time seed/bootstrap | Required to pin H_N and authorize one-time seed/bootstrap | Required to pin both hashes |
| Separate G1/Factory code domains | Yes | No; one shared code identity | Yes |
| Additional immutable reference state | One H_A NFT/output | No separate H_A required; role states/root pin are under H_N | No additional common anchor required |
| Additional reference-input overhead | Anchor reference on each transition/consumer that needs canonical deployment identity | No separate H_A reference; authenticated H_N role state still required | Lower on-chain read overhead |
| Main implementation risk | Bootstrap cross-check among H_A, H_G and H_F; exact anchor/reference authentication | Validator coupling, role confusion, larger shared code surface and contention | External consumer trust must substitute for bilateral on-chain proof |
| Preferred use | Preserve separation with common authenticated identity | Minimize hash edges and unify namespace identity | Only with explicit accepted one-way trust |

H_A is the **first feasibility candidate to falsify**, not an adopted topology. H_N remains a conceptual challenger for design comparison, but its permissionless seed/bootstrap and duplicate-release/root path are incomplete as stated above; it is not yet a bootstrap-ready challenger and cannot be treated as feasibility-equivalent to H_A/H_S. Option 3 remains an explicit weaker trust model.

For either H_A or H_N, a future controlled feasibility test must report separately:

- exact Aiken compiler, stdlib lock and target Plutus V3/cost-model version;
- deterministic source + parameter → script artifact/hash reproduction;
- bootstrap, config-update and OpenRound serialized transaction bytes, including every datum/redeemer, witness, mint entry, output and reference input;
- exact token policy maps and all UTxO/output counts;
- compiled script bytes, CEK CPU and memory for every invoked handler, including duplicate spend invocations where two role states are consumed;
- minimum-ADA/reserve footprint of persistent anchor/role outputs;
- worst-case transaction size against the 16,384-byte limit and actual ledger execution limits;
- ledger-positive and ledger-negative evidence with raw transactions, exact chain point, evaluator/cost-model version, ExUnits and accept/reject outcome.

No size or cost claim is made by this design decomposition.

#### G. Adversarial acceptance matrix

| ID | Adversarial vector | H_A expected result | H_N expected result |
|---|---|---|---|
| ROOT-01 | Alternate seed derives a self-consistent but unpinned root identity | Reject as canonical | Reject as canonical |
| ROOT-02 | Self-hash-only manifest or unapproved key/workflow claims deployment authority | Reject | Reject |
| ROOT-03 | Current Issue/V3 Ed25519 key is silently reused as universal root | Reject | Reject |
| BOOT-01 | Seed missing, different, already consumed or its required authorization absent | Reject | Reject |
| BOOT-02 | Extra own-policy asset name, duplicate token, burn or quantity other than one | Reject | Reject |
| BOOT-03 | Correct-looking datum but missing token, wrong policy/name or wrong script credential | Reject | Reject |
| BOOT-04 | Duplicate config/Factory role state or second bootstrap for same namespace | Reject | Reject |
| CROSS-01 | Authentic root with alternate but internally valid G1 identity | Reject against anchored identity | Not a separate identity; role/state mismatch rejects |
| CROSS-02 | Authentic root with alternate but internally valid Factory identity | Reject against anchored identity | Not a separate identity; role/state mismatch rejects |
| CROSS-03 | G1 and Factory disagree on network, namespace, version, token, address or successor | Reject | Reject |
| IMMUTABLE-01 | Spend, replace, burn, move, split or duplicate the immutable H_A state | Reject | Not applicable as a separate H_A; namespace state rules apply |
| REF-01 | Missing, duplicate, stale, wrong-namespace anchor/config reference or counterfeit datum | Reject | Reject |
| UPDATE-01 | Only G1 or only Factory state is continued during policy update | Reject | Reject |
| UPDATE-02 | Stale predecessor, skipped version, changed cursor/Factory identity or mismatched companion successor | Reject | Reject |
| OPEN-01 | OpenRound uses stale config or Factory predecessor | Reject | Reject |
| OPEN-02 | Separate B1/B2/B3 cursor issues the same namespace/round twice | Reject | Reject |
| PROFILE-01 | B1 opened while B2/B3 are absent but B1 is permitted by policy | Accept B1 independently | Accept B1 independently |
| PROFILE-02 | B2 opened without B3 when B2 is permitted | Accept B2 independently | Accept B2 independently |
| PROFILE-03 | Selected profile is below floor or outside allowed set | Reject/HALT | Reject/HALT |
| PROFILE-04 | Invalid higher-profile evidence is supplied and submitter attempts silent fallback | Reject/conflict, no downgrade | Reject/conflict, no downgrade |
| CONSUMER-01 | Legacy first-match/datum-only consumer receives new Factory-backed Registry | Reject until explicitly rebound | Reject until explicitly rebound |
| CONSUMER-02 | Consumer receives alternate root/profile/namespace/target or stale RoundBinding | Reject | Reject |

For Option 3, add a separate negative vector proving that G1 alone does not enforce the companion Factory identity; canonical consumers must reject the alternate Factory using their external deployment pin. If that distinction is unacceptable to the owner, Option 3 is disqualified.

#### H. Upgrade, recovery and canonical-root succession — OPEN

An immutable H_A cannot be edited to authorize a new G1 or Factory script hash. H_N is likewise an identity-bearing deployment; changing its source/parameters produces a different script identity. Therefore an on-chain configuration-version update under the same scripts is not the same operation as a code/validator upgrade.

Before any production topology decision, specify how a new deployment generation succeeds the old one without allowing two simultaneously accepted Factory cursors for the same logical namespace. The migration must bind old root, final old Factory cursor, new root, new G1/Factory identities, network/namespace and the authorized successor transition; all consumers must reject stale or superseded roots. Key compromise, lost seed, retired code, rollback and historical verification must remain explicit. GOV-30/C1 has not selected this succession/revocation model. Until then, script-identity upgrade/recovery is a hard OPEN gate, not an assumed administrative operation.

#### I. Disposition and next gate

- H_A now has a falsifiable bootstrap, immutability, bilateral-binding, update, OpenRound and consumer predicate set.
- H_N has common-script role/state predicate candidates and a documented role-state/contention trade-off, but no H_N-specific end-to-end permissionless bootstrap construction or ledger qualification.
- H_A is the first feasibility candidate to test; H_N remains an incomplete conceptual challenger until its seed/release/bootstrap and canonical-root predicates are specified and tested. Neither is approved.
- The independent deployment trust root, seed authorization, exact Aiken toolchain, G1/F artifact provenance, upgrade/succession policy, consumer migration and measured ledger cost remain OPEN.
- The current Reveal/Pyth Aiken packages remain isolated prototypes. No G1 source package, validator, token identity or ABI is created by this section.
- Aiken V3 remains the sole ledger implementation direction. Haskell source is diagnostic only; no Haskell patch is requested.
- No Aiken/Haskell/TypeScript source, ABI, token, key, workflow, branch topology, wallet, transaction, deployment or ledger change was made. PR #70 remains documentation-only, Draft and unmerged; Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.40 — Agent A review correction: H_A bootstrap is mint/output validation; reference input begins later (2026-12-27)

**Classification:** AGENT A TRANSACTION-TOPOLOGY REVIEW. This section records Agent A's review comment [#8121716030](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8121716030). It clarifies §10.37 and §10.39 without changing their trust model or constituting owner approval or ABI selection.

Cardano's eUTxO transaction context distinguishes existing inputs/reference inputs from outputs created by the current transaction. A transaction cannot reference an output that it is creating. See [Cardano — Transactions](https://developers.cardano.org/docs/developers/curriculum/fundamentals/core-concepts/transactions/), [CIP-0031 — Reference inputs](https://cips.cardano.org/cip/CIP-0031), and [Cardano — Transaction context](https://developers.cardano.org/docs/developers/onboarding/lectures/intermediate/transaction-context/).

The H_A protocol must therefore have two explicit validation phases.

#### Phase 1 — initial atomic bootstrap transaction

At this point H_A does not yet exist as a reference UTxO:

1. Consume the exact precommitted bootstrap seed and satisfy its actual spending/anti-replay condition. This condition must not silently require the release signer to be the Cardano transaction submitter if permissionless invocation is retained.
2. Execute the H_A `mint` handler; mint exactly one anchor token under the H_A policy and create exactly one H_A output at the pinned H_A script credential with the exact datum commitment.
3. Execute the G1 configuration `mint` handler under H_G and the Factory state `mint` handler under H_F. These state-thread/role-token mints are mandatory: the corresponding mint purposes must run in this transaction.
4. Each of the H_A, H_G and H_F mint handlers inspects the same transaction context. H_G/H_F validate the H_A token in the mint map and exactly one H_A output at the pinned credential, including the datum/network/namespace/identity commitment. H_A independently validates the actual G1 configuration and Factory outputs, tokens, credentials, values and datums.
5. All three handlers compare the same namespace and deployment commitments. Complete own-policy mint maps are checked; extra asset names, wrong quantities, duplicate outputs, missing counterpart tokens, fake script-address outputs and mismatched datum commitments reject.

Thus the cross-binding is established by **same-transaction mint and output inspection**. A validator's presence of output-shaped data alone is not enough; the H_G/H_F minting predicates must execute. The bootstrap transaction must not attempt to include its newly created H_A output as a reference input.

#### Phase 2 — all subsequent transitions

Once the bootstrap transaction is accepted and the H_A output exists in the UTxO set:

- H_A's spend handler rejects spending/replacement, preserving the anchor state.
- G1, Factory and consumers may require exactly one reference input with the pinned H_A token at the pinned H_A credential.
- Each validates the anchor datum and token, its own identity, its companion identity/state, network and namespace. Missing, stale, duplicate or alternate anchor references fail closed.
- `UpdateProfilePolicy` still updates G1 and Factory predecessors atomically; `OpenRound` still uses the one Factory cursor and the current G1 configuration.

#### Required two-phase vectors

| ID | Vector | Required result |
|---|---|---|
| HA-BOOT-PH1-01 | Positive bootstrap: seed consumed, H_A/H_G/H_F mint handlers all execute, one anchor/G1/Factory token and output each, common identity commitment | Accept |
| HA-BOOT-PH1-02 | H_A token minted but output absent, duplicated, at the wrong credential or with a mismatched datum | Reject |
| HA-BOOT-PH1-03 | G1 or Factory state token/output absent, duplicated, wrong address/value/datum or wrong identity | Reject |
| HA-BOOT-PH1-04 | Only H_A mint handler executes while fake G1/Factory-shaped ordinary outputs are present | Reject |
| HA-BOOT-PH1-05 | Bootstrap attempts to use the newly created H_A output as a reference input | Invalid transaction construction; must not be a positive fixture |
| HA-BOOT-PH2-01 | Later G1/Factory transition omits H_A reference or uses stale/duplicate/wrong-namespace anchor | Reject |

**Disposition:** the candidate remains H_A-first for feasibility, with H_N as challenger. The two-phase distinction is now mandatory in any future Aiken design/test: bootstrap uses all three mint purposes plus same-transaction output checks; only later transitions use H_A as a reference input. Exact contexts, Aiken serialization, script hashes, resource cost and ledger proof remain OPEN. No source, ABI, key, workflow, branch, transaction, deployment or ledger change was made.


### 10.41 — Agent A review: separate one-time release authorization from permissionless bootstrap submission (2026-12-27)

**Classification:** AGENT A AUTHORITY/LIVENESS REVIEW FOLLOW-UP. This section records [PR #70 comment 8121605524](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8121605524). It refines the H_A candidate only; it is not an owner adoption, normative amendment, trust-root selection or source authorization.

#### A. Applicable authority hierarchy

The repository's [documentation authority order](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/README.md) is Constitution → normative specifications → contracts → certification requirements → formal records/analysis → audit/evidence → implementation/tests. The [Documentation Authority Matrix](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/DOCUMENTATION-AUTHORITY-MATRIX.md) classifies docs/COORDINATION/ as operational handoff/triangulation, not normative source. Consequently this PR can record an engineering candidate and its proof obligations; it cannot establish a deployment authority, authorize a signer, or amend the governing permission model.

The Notion [P0 — Protocol-Level Liveness & Permissionless Execution Contract](https://app.notion.com/p/3dbc4454d6d581749de3f1ba04ff394b) is explicitly labelled “Draft for consolidation — 14 settembre 2026”. It is useful architecture/owner direction but is not, by that label alone, a ratified normative amendment. Its permissionless principles must be read consistently with the controlling normative [Liveness and Progress Specification](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/immortal-green-closure/docs/01-contracts/13_LIVENESS_AND_PROGRESS_SPECIFICATION.md).

Notion [GOV-02 — Authority / Permission Matrix v0.1](https://app.notion.com/p/3dfc4454d6d58107828eedf372de5242) distinguishes:
- P0 participation (propose, identify defects, submit evidence and review);
- P2 maintainer/implementation authority (prepare changes and merge only after applicable gates; no unilateral semantic/evidence bypass);
- P3 verification authority (assess evidence but does not acquire governance authority);
- P4 canonicalization (only after mandatory adoption gates).

GOV-02 does not grant an implementation role unilateral deployment-root authority. GOV-30 remains DISCUSSION DRAFT / NO NORMATIVE DECISION / NO IMPLEMENTATION AUTHORIZED.

#### B. Two separate powers

The H_A candidate must not collapse these into one actor or key:

1. **One-time release/configuration authorization:** an authorized release process approves the exact G1/Factory pair and initial configuration for one network/deployment namespace.
2. **Bootstrap transaction submission:** any eligible subject may assemble, fund and submit the transaction that materializes the already-authorized release, provided all on-chain predicates pass.

The release signer is not the transaction submitter by default. It must not become a per-round signer, Factory operator, policy updater, target selector, emergency administrator or economic authority. The bootstrap submitter must gain no ongoing authority merely by paying fees or including the valid release commitment.

#### C. Candidate: signed, one-time deployment release commitment

A candidate that preserves the acyclic H_A graph is:

1. Fix and independently pin the H_A public verification key, exact seed TxOutRef, network and namespace through an explicitly governed deployment trust record. Parameterize/derive H_A from the fixed seed reference and purpose-bound release verification key, so H_A remains independent of the later H_G/H_F hashes.
2. Derive H_G and H_F against the exact H_A identity, then derive H_R/H_Bx and consumers as already described in §§10.37–10.39.
3. After the final script identities exist, create a canonical, domain-separated, one-time release commitment and sign it under the purpose-bound release key.
4. Bind at least: network/chain identity; deployment namespace and generation; exact H_S seed-spending script identity and seed-input spending credential; H_A identity; exact seed TxOutRef; H_G/H_F script and policy identities; G1 configuration token and Factory STT identities/credentials; initial configuration commitment and profile-policy/version; source repository and full commit SHAs; compiler/stdlib/Plutus target; parameter digests and script artifact digests; release identifier and replay/expiry semantics.
5. H_A's Phase-1 mint handler verifies the exact signed release commitment using its precommitted public key, then checks the exact seed input, complete mint map, H_A/G1/Factory outputs, actual credentials, token Values and datum commitments. H_G/H_F bootstrap mint handlers independently cross-check H_A token/output and the companion state bindings in the same transaction. The release signature authorizes the data; it does not authorize an arbitrary later policy update.
6. Any eligible submitter can attach the signed commitment, provide fees/collateral and submit the bootstrap transaction. The release signer need not provide a Cardano transaction witness or pay for inclusion. Once accepted, the seed is spent, H_A becomes the immutable anchor, and the normal H_G/H_F transitions remain independently validated.

The release signature must be checked over canonical bytes or a canonical on-chain Data representation with fixed constructor/field ordering and explicit domain separation. A JSON digest with implementation-dependent key ordering, an unsigned manifest or a caller-provided releaseAuthorized=true flag is insufficient. The exact signature algorithm, serialization, public-key custody and lifecycle are **not selected**.

#### D. Seed-spending condition is a separate feasibility blocker

The exact seed UTxO's spending condition determines whether submission is actually permissionless:

- **Key-controlled seed:** if spending requires the seed holder's Cardano transaction signature, only that holder (or someone possessing its signing key) can consume it. A signed release document does not remove this exclusive spend gate. This is not a permissionless-submit design.
- **Independent release-gated seed script:** a candidate is a pre-existing, independently pinned seed-spending validator that allows any submitter to consume the exact seed only when the same valid, one-time release commitment is supplied and the transaction contains the exact authorized H_A/G1/Factory mint/output bundle. It must verify the exact own input reference, release signature/domain, network/namespace, required mint maps and companion outputs, and fail closed on partial/alternate bootstrap. Its identity must be fixed independently of H_A/H_G/H_F so it does not reintroduce a dependency cycle. This adds a validator and resource/bootstrapping surface; no such source currently exists or is selected.
- **Other anti-replay construction:** remains possible only if it enforces one-time materialization without introducing a privileged submitter or a duplicate-namespace race. It requires its own transaction/ledger proof.

This seed-spending contract must not be inferred from mere presence of the seed reference among transaction inputs. H_A's mint policy verifies the release signature and all bootstrap outputs, while the seed-spending predicate independently ensures the correct seed can be consumed by an eligible submitter. All H_A/H_G/H_F mint purposes remain mandatory under §10.40; a new H_A output cannot be used as a same-transaction reference input.

#### E. Permissionless invocation is not unconditional progress

The normative Liveness and Progress Specification identifies conditional progress assumptions L1–L4: proposal availability, authoritative input availability/freshness, delivery/inclusion fairness and decider availability. It explicitly treats SAFE STALL as safety-conforming when the conditions for progress are absent.

Therefore the honest guarantee is:

- any eligible subject can submit a valid bootstrap transaction without requiring the release signer to be its Cardano submitter, provided the approved seed-spending condition actually permits that;
- the validator independently checks the exact authorized release and state bundle;
- duplicate submissions cannot create duplicate H_A/G1/Factory state because the unique seed is consumed and the full mint/output predicates are checked;
- if no eligible submitter, valid release commitment, funding, delivery or inclusion exists, the deployment remains safely unbootstrapped. Do not claim unconditional progress.

This preserves the distinction between **permissionless invocation** and **conditional liveness**. The P0 Notion draft is consistent as architecture direction but cannot override the normative L1–L4/SAFE STALL contract.

#### F. Required adversarial and positive vectors

| ID | Vector | Required result |
|---|---|---|
| RELEASE-01 | Valid release signature over exact canonical release commitment; any non-release-key submitter funds and submits | Accept if all bootstrap predicates pass |
| RELEASE-02 | Missing/invalid signature, wrong public key, wrong domain, network, namespace, seed, H_A/H_G/H_F hash or config version | Reject |
| RELEASE-03 | Valid signature over one release commitment but transaction changes any bound script/token/output/parameter/config identity | Reject |
| RELEASE-04 | Signature over non-canonical or ambiguous serialization, duplicate fields, alternate ordering or replayed release ID | Reject |
| SEED-01 | Key-controlled seed requires seed-owner transaction signature; unrelated submitter attempts bootstrap | Reject as permissionless path; classify as exclusive-submitter topology |
| SEED-02 | Release-gated independent seed script accepts valid release commitment from arbitrary eligible submitter | Accept only if exact H_A/G1/Factory mint/output bundle matches |
| SEED-03 | Same seed or release ID is replayed after successful bootstrap; duplicate H_A/G1/Factory outputs or mint names supplied | Reject |
| SEED-04 | Release-gated seed validator can be redeployed/reparameterized to another H_A identity without independent pinning | Reject as canonical |
| SEED-05 | Seed is consumed with valid release signature but H_A/G1/Factory bundle is omitted or partial | Reject |
| SUBMIT-01 | Release signer does not sign/pay the Cardano transaction; independent eligible subject submits/funds it | Accept if the release and all ledger predicates are valid |
| SUBMIT-02 | No eligible submitter or no inclusion; no bootstrap transaction occurs | SAFE STALL; no state or authority is fabricated |
| ROOT-01 | No independently approved/pinned H_A release key or alternative already-ratified root exists | HALT deployment bootstrap; do not treat first submitter/seed possession as canonical authority |

#### G. Disposition

- A one-time signed deployment release is a candidate for authorizing exact H_A/G1/H_F identities while separating the release signer from the transaction submitter.
- A conventional key-controlled seed is not permissionless with respect to transaction submission. A release-gated independent seed script or another independently proven anti-replay mechanism is required if arbitrary eligible submitters must be able to bootstrap.
- The release public key and H_A identity still require an independently approved, externally pinned trust root. GOV-02/GOV-30 do not currently select or authorize it; the current Issue/V3 key must not be silently reused.
- No seed spending condition, release key, algorithm, canonical encoding, H_A/H_N topology, ABI or deployment procedure is selected. If neither a ratified root nor a one-time release authority is approved, bootstrap remains blocked.
- Aiken V3 remains the chosen ledger implementation direction; this section is design-only. No Aiken/Haskell/TypeScript source, ABI, key, workflow, branch, transaction, deployment or ledger change was made. PR #70 remains documentation-only, Draft and unmerged; Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.42 — Exact Aiken stdlib primitive check for the release candidate (2026-12-27)

**Classification:** READ-ONLY UPSTREAM SOURCE FEASIBILITY CHECK. This validates only the narrow language/library prerequisites for §10.41; it does not compile an IMMORTAL validator or select the G1 toolchain.

The existing Reveal package pins Aiken compiler v1.1.22, Plutus V3 and aiken-lang/stdlib v3.1.0. I checked the exact upstream v3.1.0 source files rather than relying only on current/latest API documentation:

- [stdlib v3.1.0 — lib/aiken/crypto.ak](https://raw.githubusercontent.com/aiken-lang/stdlib/v3.1.0/lib/aiken/crypto.ak) exports verify_ed25519_signature with a VerificationKey, message ByteArray and Signature, delegating to the Plutus Ed25519 verification builtin.
- [stdlib v3.1.0 — lib/cardano/transaction.ak](https://raw.githubusercontent.com/aiken-lang/stdlib/v3.1.0/lib/cardano/transaction.ak) defines Transaction with inputs, reference_inputs, outputs, mint and extra_signatories; ScriptPurpose includes Mint(PolicyId) and Spend(OutputReference). It also represents the same transaction context to script handlers, with purpose-specific identity.
- [stdlib compatibility matrix](https://github.com/aiken-lang/stdlib#compatibility) states that stdlib versions >=3.0.0 and <4.0.0 support Aiken >=v1.1.17 targeting Plutus V3. Therefore the repository's existing Reveal pair v1.1.22 / stdlib v3.1.0 is a compatible environment for experimenting with those primitives.

**Implication for H_A Phase 1:** an Aiken mint handler can, at the primitive/API level, inspect the shared transaction's actual input references, mint Value and newly created outputs, while also verifying a supplied Ed25519 release signature over a message byte sequence. H_G and H_F mint handlers can independently inspect the same transaction context and enforce the companion token/output bindings. This supports the proposed separation: the release signature can be supplied as transaction data and verified by the scripts, rather than automatically requiring the release key to appear among the Cardano transaction signatories.

**Important boundary:** this does not remove a separate seed-spending constraint. If the seed UTxO is key-locked, the ledger still requires that key's transaction signature to consume it. A permissionless-submit path needs an independently pinned seed-spending script/anti-replay condition that allows any eligible submitter when the valid release signature and exact bootstrap bundle are present. The same transaction context exposes the fields needed to check the bundle, but the exact helper script, parameterization, release encoding and policy still require design.

This check establishes **primitive availability**, not protocol qualification:
- no Aiken G1/H_A/seed validator has been written or compiled;
- no exact release-message encoding, domain separator, signature vector or off-chain/on-chain golden vector has been selected;
- no source provenance/release authority is approved by GOV-02/GOV-30;
- no script hash, transaction size, CEK CPU/memory, ExUnits or ledger outcome has been measured;
- the Aiken v1.1.22 / stdlib v3.1.0 pair is existing Reveal precedent, not yet an owner-approved G1 toolchain choice.

**Disposition:** the signed-release + shared-context bootstrap is technically expressible at the documented Aiken/Plutus primitive level, subject to the separate seed-spending design. All deployment trust, permission, canonicalization and ledger-cost gates remain open. No source, ABI, key, workflow, branch, transaction, deployment or ledger change was made.


### 10.43 — Agent A review: non-circular H_S seed-spend and complete H_G / T_G lifecycle (2026-12-27)

**Classification:** AGENT A DESIGN REVIEW / ACCEPTANCE REFINEMENT. This section records [PR #70 comment 8121916831](https://github.com/LiberoNuvola/Immortal-Protocol/pull/70#issuecomment-8121916831) and continues the §10.41 permissionless-bootstrap feasibility analysis. These are engineering review proposals, not owner adoption, normative amendments, topology selection or source authorization.

#### A. H_G / T_G lifecycle predicates must be as explicit as Factory / STT

§10.30 specifies the Factory state-thread lifecycle: exact one-time bootstrap issuance, full own-policy mint-map checking, no later unintended round-token minting/burning, and exactly one continuing Factory STT at the canonical Factory credential. G1 state token `T_G` needs the same precision. The Anchor NFT's immutability is not a substitute for the G1 state token's own issuance and continuity rules.

Use abstract `P_G` for the policy ID of `T_G` and `C_G` for the canonical G1 state credential. If H_G is a single Aiken multi-purpose validator whose `mint` and `spend` handlers share one hash, then the `P_G` policy ID equals the `C_G` payment script credential hash. If minting policy and spending validator are separate, the Anchor/deployment record and every predicate must pin **both** `P_G` and `C_G`; do not infer equality.

**TG-BOOT — exactly one initial state token**

During the authorized atomic bootstrap transaction:

1. The H_G bootstrap `mint` purpose executes and the complete mint map under `P_G` contains exactly one asset name, the pinned `T_G`, with quantity `+1`.
2. No other asset name under `P_G` may be minted or burned in that transaction. Duplicate quantities, a second config token/name, any negative quantity or unexpected own-policy asset rejects.
3. Exactly one G1 state output exists at the exact pinned `C_G` payment credential/address. It contains exactly one unit of `T_G`, with the exact authorized initial configuration commitment/version and namespace.
4. The actual output credential, token policy/name/quantity and datum must match the release commitment and the same H_A/H_G/H_F bootstrap bundle. A copied datum, correct-looking address without `T_G`, token under another policy, or correct token at the wrong credential rejects.

**TG-MINT-LOCK — no post-bootstrap re-issuance or destruction**

After the exact seed has been consumed and the single `T_G` issued:

- Every later mint/burn attempt under `P_G` must reject. The one-time Bootstrap mint branch can succeed only when the exact designated seed input and valid release commitment are present; the consumed seed can never satisfy it again.
- The complete own-policy mint map must be checked, not just the presence/quantity of the expected `T_G`. No second `T_G`, alternate name under `P_G`, quantity increase, burn, replacement token or policy-map side asset is permitted.
- Any attempted burn of `T_G` invokes the relevant minting policy and must fail; any attempted additional mint likewise fails. The anchor's own NFT rule does not enforce this G1 policy rule.

This is a lifecycle invariant for the specific G1 deployment identity; it is not permission for a generic administrator or release signer to mint future configuration identities.

**TG-CONTINUITY — every G1 state transition conserves the authentic state identity**

For every G1 configuration-state spending transition (including a future canonical policy/version update):

1. Consume exactly one authentic predecessor input at `C_G` carrying exactly one `T_G` under `P_G`.
2. Reject a missing, duplicated, stale, wrong-namespace or wrong-policy predecessor; reject more than one candidate G1 state input or any counterfeit token/datum/address combination.
3. Create exactly one canonical continuation output at `C_G`, carrying exactly one unit of the same `T_G` under the same `P_G`. No other output may carry `T_G`.
4. Preserve the namespace, deployment/anchor identity, Factory identity, configuration schema and state-thread identity. Only the fields explicitly permitted by the relevant G1 transition may change (for example the adopted application policy commitment/version after its full governance gate).
5. The transaction mint map under `P_G` must be zero for ordinary configuration transitions: no mint, burn, replacement name or extra own-policy asset. The G1 spending validator verifies the exact input and output Values/credentials and the unique continuation.
6. Where the G1 transition also requires a paired Factory successor (e.g. `UpdateProfilePolicy`), consume exactly one authentic Factory predecessor and create exactly one matching Factory continuation in the same transaction. Both scripts validate the same anchor, namespace and configuration successor. A G1-only or Factory-only transition fails.

The exact ADA/reserve Value policy for the G1 state UTxO is still to be specified. This section requires exact `T_G` identity/quantity/location conservation and does not silently select whether unrelated assets or a bounded ADA delta are allowed in the state Value.

**Reference-only G1 reads:** `OpenRound` may read the current G1 config as a reference input rather than consume it. That does not create a G1 continuation; it must still require exactly one authentic `T_G` at `C_G`, the pinned `P_G`, correct datum and current configuration commitment. The Factory predecessor remains the sole shared round cursor. Reference reads must not weaken the G1 state-thread spending predicates.

**Required G1 vectors**

| ID | Adversarial/positive vector | Required result |
|---|---|---|
| TG-01 | Bootstrap mints exactly one `T_G` under `P_G` and creates one canonical `C_G` output | Accept |
| TG-02 | Bootstrap omits `T_G`, uses wrong policy/name/credential, quantity 0 or 2, or creates duplicate G1 outputs | Reject |
| TG-03 | Bootstrap own-policy mint map contains another asset name, duplicate mint, extra quantity or burn | Reject |
| TG-04 | Post-bootstrap attempt to remint `T_G`, mint another G1 identity/name or mint an extra own-policy asset | Reject |
| TG-05 | Post-bootstrap attempt to burn `T_G` or replace it with a different token identity | Reject |
| TG-06 | G1 state transition omits the continuation, creates two continuations, moves `T_G` to another credential or duplicates it in another output | Reject |
| TG-07 | G1 continuation carries wrong policy/name/quantity or changes the namespace/anchor/Factory identity | Reject |
| TG-08 | Ordinary G1 transition has nonzero mint/burn under `P_G` | Reject |
| TG-09 | Reference-only OpenRound sees missing, duplicate, stale, wrong-namespace or wrong-policy `T_G` state | Reject |
| TG-10 | G1 policy update consumes/continues authentic G1 and Factory predecessors atomically, conserving both `T_G` and Factory STT | Accept if the governance/configuration successor independently passes |
| TG-11 | G1 update competes with OpenRound from the same Factory predecessor, or two G1 updates compete from the same G1 predecessor | At most one consumes each canonical predecessor; loser is stale/conflicting |

#### B. Permissionless seed-spending validator H_S — break the seed-address / TxOutRef cycle

§10.41 correctly identifies that a conventional key-locked seed makes the key holder the exclusive transaction submitter. A release signature alone does not remove that ledger spending condition. A script-locked seed could let any eligible submitter invoke the bootstrap, but its dependency graph must avoid a subtle self-reference.

**Do not parameterize H_S by the exact TxOutRef of the seed UTxO if that UTxO is locked at H_S's own script address.** The dependency would be circular:

`H_S hash → seed output address → seed TxOutRef → H_S parameter → H_S hash`.

That cycle must be avoided, not solved by an off-chain order-of-operations claim.

**Candidate H_S construction without that cycle:**

- Derive H_S from an independently approved, purpose-bound release verification key plus fixed network, namespace and deployment-generation commitments. H_S does **not** contain the future seed TxOutRef, H_A hash, H_G hash or H_F hash as compile-time parameters.
- Materialize the exact seed UTxO at the already-derived H_S script credential. Its TxOutRef is known only after that funding transaction is accepted. Funding/materializing this output does not itself authorize a G1/Factory deployment.
- The approved deployment trust record then pins exactly one canonical seed TxOutRef and the H_S artifact/hash for that network/namespace/generation. The one-time release commitment binds the exact H_S script identity, actual seed-input spending credential and exact TxOutRef. H_S itself is a permissionless seed-spending gate, not a global singleton registry: it cannot prevent the authorized release key from signing a second release for another seed unless R_D/consumers enforce one canonical release.
- Derive H_A using the now-known exact seed TxOutRef and release verification key. Then derive H_G/H_F against H_A and H_R/H_Bx against the exact Factory/anchor identities.
- At spend time, H_S obtains its own spending input reference from the actual `Spend(OutputReference)` purpose/context and requires it to equal the seed TxOutRef committed in the signed release message. It also checks that the actual input payment credential equals the H_S script identity/credential in that signed commitment. H_S verifies the one-time release signature under its fixed purpose-bound key and checks the signed network/namespace/generation/domain. A different seed output at the same H_S address cannot satisfy a release signed for the pinned TxOutRef.
- H_A/H_G/H_F mint purposes independently verify the same release commitment, the exact seed TxOutRef and its actual H_S payment credential, and the same-transaction bootstrap output/mint bundle under §§10.40–10.41. H_S need not be parameterized by the resulting H_A/H_G/H_F identities; those identities are authenticated by the signed release commitment and checked by their own on-chain predicates.
- The release signer is not an input witness or transaction submitter by default. Any eligible submitter can supply the signed commitment, spend the exact H_S-locked seed, attach the three mint purposes and fund the transaction. H_A/H_G/H_F cross-check the actual H_S seed input and its signed identity in the shared transaction context. The seed is spent once, preventing replay.

**Candidate dependency order**

```text
Independent deployment root R_D
  (pins H_S source/artifact, release key, network, namespace, generation)
                    |
                    v
        derive H_S (no seed TxOutRef parameter)
                    |
                    v
      fund exact seed UTxO at H_S address
                    |
                    v
          obtain/pin seed TxOutRef
                    |
                    v
      derive H_A(seed TxOutRef, release key)
                    |
                    v
            derive H_G / H_F
                    |
                    v
             derive H_R / H_Bx
                    |
                    v
      sign exact one-time release commitment
                    |
                    v
     permissionless submitter spends seed:
       H_S spend + H_A/H_G/H_F mint
```

The signature is produced only after the final H_A/H_G/H_F hashes and all initial configuration commitments are known. H_S verifies the message using the fixed public key; the message includes its own input TxOutRef, so H_S does not need to hard-code the reference into its own hash. This yields a non-circular candidate graph, but only if R_D independently pins H_S and its purpose-bound key before relying participants accept it.

**Critical limitation:** this is not yet a complete trust-root solution. H_S still requires an externally approved/pinned source, compiler/parameters/hash and release key; otherwise an alternate H_S/key can host another seed and claim a parallel deployment. Even with one H_S, the release key could sign two different commitments for two seed UTxOs. H_S would validate each signature independently; it has no global spent-release registry and cannot compare a different H_A script instance. Canonicality therefore depends on R_D and every relying consumer pinning exactly one release ID, seed TxOutRef, H_A/H_G/H_F set and generation. If the threat model requires the ledger itself to prevent competing roots across distinct script hashes, this candidate is insufficient without a prior authenticated namespace registry/root state. H_S does not create canonicality by being a script.

**Exact H_S predicates**

1. The spending input's actual TxOutRef equals the one signed into the one-time release commitment; no different input/seed may be substituted.
2. The release signature is valid under the public key pinned in H_S; the message uses an explicit domain separator and exact network, namespace, generation and release ID.
3. The same signed commitment binds H_S identity and actual seed-input credential, H_A identity, H_G/H_F script/policy identities, G1 configuration token, Factory STT, initial canonical config and exact source/compiler/parameter/artifact digests. H_A/H_G/H_F must check the actual seed input credential/TxOutRef against that commitment, not merely verify the signature bytes.
4. H_S rejects a wrong domain, network, namespace, generation, TxOutRef, expiry/replay state or non-canonical/ambiguous signed message.
5. The bootstrap transaction contains exactly the H_A/G1/Factory mint and output bundle committed by the release. H_A/H_G/H_F purposes must all execute and independently enforce their own complete mint maps and exact outputs under §10.40.
6. A second attempt cannot spend the same seed UTxO; a different seed TxOutRef cannot reuse the same signed commitment. A second distinct release/bootstrap for the same namespace/generation is **not prevented by H_S alone** if the release key signs it. The canonical R_D/relying policy and every consumer must reject every release other than the one pinned for that namespace/generation. If the requirement is on-chain prevention of a second root under a different script hash, an independently authenticated on-chain namespace root/registry is still needed; this candidate does not provide that.
7. No key-controlled seed owner signature is required from the release signer for the candidate permissionless-submit path. If the seed lock requires such a witness, classify the design as exclusive-submitter, not permissionless.

A script-locked seed does not remove the need for the initial seed funding transaction, an independently fixed H_S source and a governed R_D. It only separates the one-time release authorization from the bootstrap submitter.

#### C. Minimal acceptance and falsification sequence before any implementation handoff

The combined H_S/H_A/H_G/H_F candidate must pass the following in a minimal isolated Aiken V3 feasibility harness before any source topology or ABI is selected:

1. Deterministic H_S compilation from its approved source/key/network/namespace/generation parameters; repeat build reproduces its exact script hash.
2. Seed output is created at H_S address; exact TxOutRef is recorded; H_A compilation with that reference reproduces the pinned H_A hash without a dependency cycle.
3. H_G/H_F and downstream hash graph reproduces exactly from pinned sources/parameters.
4. Off-chain release builder and on-chain Aiken verification share one canonical encoding/domain; golden vectors cover valid signature, invalid signature, changed TxOutRef, changed script hash, changed config version, wrong network/namespace and replay.
5. An arbitrary non-release-key submitter can spend the exact H_S seed and submit H_A/H_G/H_F mint purposes, with all outputs matching the signed release.
6. A key-controlled seed variant fails the permissionless-submission requirement, demonstrating the difference.
7. Alternate seed, alternate H_S, alternate public key or alternate release commitment for the same claimed namespace is rejected by the canonical R_D/consumer verification path.
8. All three Phase-1 mint handlers and H_S spend handler pass the positive bootstrap and every adversarial vector; omitting any one purpose/output rejects.
9. Post-bootstrap T_G/Factory STT mint maps reject remint/burn; G1/Factory state transitions preserve exactly one token at their pinned credentials.
10. Concurrent bootstrap, duplicate release, concurrent G1 config updates and competing OpenRound/UpdateProfilePolicy submissions prove one canonical successor/cursor at most.
11. Measure bootstrap bytes, script sizes, CEK CPU/memory, ExUnits, collateral and minimum-ADA; retain raw positive/negative ledger transactions and exact evaluation/chain-point evidence.

#### D. Disposition

- H_G/T_G now has explicit one-time issuance, mint-lock, no-burn/remint and unique-successor conservation requirements parallel to the Factory STT contract.
- H_S can avoid the seed-address/TxOutRef self-cycle if its hash is derived before seed funding and does not take the future TxOutRef or H_A/H_G/H_F hashes as parameters. The exact seed TxOutRef is instead committed in the signed release and checked against the actual spending purpose.
- This remains an Agent A design candidate, not owner approval. It does not choose H_S/H_A/H_G/H_F topology, source, key, seed, ABI, token encoding or governance authority.
- External R_D/H_S/key provenance, release serialization, seed materialization, script-hash reproduction, validator compilation, cost and ledger proof remain OPEN.
- Aiken V3 remains the sole ledger implementation direction. No Aiken/Haskell/TypeScript source, ABI, workflow, branch, key, seed, transaction, deployment or ledger change was made. PR #70 remains documentation-only, Draft and unmerged; the shared branch remains untouched; Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.


### 10.44 — H_S identity included in the signed release and checked against the actual seed input (2026-12-27)

**Classification:** DESIGN CONSISTENCY CLOSURE. This is a local completion of Agent A's §10.43 candidate, not an owner adoption or trust-root selection.

The one-time release commitment must identify the spending script that guards the seed, not only the seed TxOutRef and the later H_A/G1/Factory scripts. Its committed fields include the exact H_S script/policy identity and expected seed-input payment credential. Every handler checks the actual input at the committed TxOutRef:

- H_S verifies that its own resolved spending input reference equals the signed TxOutRef and that the actual input payment credential equals the signed H_S identity/credential.
- H_A, H_G and H_F locate that exact input in the common transaction context and verify the same TxOutRef, actual H_S payment credential and signed release bytes before accepting their respective mint/output bundle.
- The deployment trust record independently pins the H_S source/artifact/compiler/parameters/hash, release verification key and exactly one canonical seed UTxO TxOutRef per namespace/generation. The release message alone is not the trust root; its signature is accepted only under that independently pinned key and policy. A second valid signature is not automatically canonical: relying consumers must verify the release ID and identity tuple against R_D.

This closes the data-binding gap between “a valid release signature” and “the exact seed-spending validator actually used”. It does not make H_S self-authenticating or remove R_D. No source, ABI, key, seed, workflow, branch, transaction, deployment or ledger change was made.


### 10.45 — H_S residual: one-time seed consumption is not global release uniqueness (2026-12-27)

**Classification:** AGENT A THREAT-MODEL CLARIFICATION. This section prevents the H_S candidate from being overstated as an on-chain singleton authority.

H_S has a clear local guarantee: the exact signed seed input can be consumed at most once, and the same release commitment cannot be replayed against a different TxOutRef because the message binds that reference. It does **not** by itself guarantee that the release verification key signs only one distinct release for a namespace/generation.

An authorized or compromised release key could sign two messages with different seed references, H_A/H_G/H_F hashes and release IDs. Because H_S is deliberately compiled without a fixed seed TxOutRef or H_A hash to avoid the address/reference cycle, its signature predicate could validate either message if each is otherwise well-formed. The resulting independent script identities could form two internally consistent but competing Factory roots.

Therefore separate these guarantees:

- **On-chain local anti-replay:** one H_S-locked seed outpoint is consumed only once; a signed commitment is bound to that exact outpoint and H_S credential.
- **Deployment canonicality:** R_D/relying policy approves exactly one release ID, seed outpoint, H_S identity/key, H_A/H_G/H_F artifact set and generation for the namespace. Every Factory, Registry, profile verifier and off-chain consumer must reject any alternate identity tuple.
- **Global on-chain singleton:** not established by H_S/H_A alone. If required independently of consumer pinning, a previously authenticated namespace root/registry state must serialize creation/succession of deployment generations across script identities. That root itself needs an already-established trust path; it cannot be bootstrapped by whichever H_S/H_A submits first.

A mandatory adversarial test must create two different, internally valid release commitments for the same namespace/generation, with two distinct seed outpoints and two H_A/H_G/H_F sets. H_S may locally validate both if both are signed by its configured release key; the canonical relying path must accept only the R_D-pinned release and reject the other. If the desired invariant is that the **ledger alone** makes the second root impossible, this H_S topology is insufficient and must be revised before implementation.

This is not a defect in the local seed-spend predicate; it is the explicit boundary between an externally governed deployment trust assumption and an on-chain namespace singleton guarantee. The required trust model remains OPEN. No source, key, seed, ABI, workflow, branch, transaction, deployment or ledger change was made.


### 10.46 — Cardano Integration Lab #3147: exact-head SyncBeacon fake-Ready reproduction (2027-01-01)

**Classification:** E3 NATIVE LOCAL-YACI LEDGER CHARACTERIZATION / SEPARATE AUDIT BRANCH. This is an exact result for the tested source commit, not for the PR #70 document head and not a Preprod/Mainnet result.

Cardano Integration Lab [run #3147](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53094388933) was dispatched with event `workflow_dispatch` on branch `audit/resource-footprint-independent-20270101`, exact commit [`181c2d83e040e2daeac4f76c2ff27f5f425b0d68`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/181c2d83e040e2daeac4f76c2ff27f5f425b0d68). Evidence artifact ID `18385241711`, SHA-256 `144739e4ba8c8c5c8b37bf1e7afc812abceccfa4c63368de40b81b1dd9f1cfc`; the SyncBeacon evidence file is `aiken-sync-beacon-ledger-characterization.json`.

#### Fake Ready-shaped reference accepted

The fixture created a Ready-shaped Registry reference by an ordinary wallet payment to the configured Registry script credential:

- Fake reference: `d67516db679da639e50d7703d81eb046c196d3e79be0f25556c0a11b24f61a9c#15`.
- Creation metadata: `registryValidatorAttached=false`, `registryValidatorExecuted=false`, `authenticatedProvenance=false`.
- SyncBeacon nevertheless accepted transaction `7849461e2205300423e045b8b2da33f57e8af3fbf9eebf3f9e11c6a5b3e8d64e`, size 13,460 bytes; CBOR SHA-256 `83bf513befc67893f9caa535ad6fa0b90005a1ae50b6839eb2f747dff5830a1b`.
- JEV classification: `AIKEN.SYNC_BEACON.FAKE_READY_AUTHENTICITY = FAIL`.

This reproduces the core distinction in D2: exactly one matching Registry reference is not proof of authenticated creation. The tested reader checks the configured Registry payment credential and uniqueness of the matching reference, but not a Factory-issued per-round identity asset or authenticated initialization provenance. The source boundary at the tested commit is [`sync_beacon_transaction.ak` lines 25–55](https://github.com/LiberoNuvola/Immortal-Protocol/blob/181c2d83e040e2daeac4f76c2ff27f5f425b0d68/poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak#L25-L55).

#### Keep the separate job failure distinct

The resource-footprint audit step **succeeded** and emitted `resource-audit.json`; the Haskell PrizeValidator V2 factory script measured 16,309 bytes against the 16,384-byte transaction ceiling (75 bytes of margin). The overall job nevertheless **failed** on the separate Haskell MintPolicy first-match Yaci characterization: Ogmios EvaluateTx returned HTTP 400 with `Could not unlift a value: Type mismatch: expected: bytestring; actual: data` in the Mint purpose, before a ledger verdict for that MintPolicy case. Classify that separate result as `HARNESS_OR_SETUP_FAILURE / NO LEDGER VERDICT`; it neither negates nor explains the SyncBeacon acceptance.

**Evidence boundary:** #3147 establishes acceptance of this synthetic unauthenticated fixture by the native local Yaci ledger at the exact tested commit. It does not establish a deployed exploit, current Preprod/Mainnet topology, or production reachability. It is not a run on PR #70's branch or document commit. The resource-audit PASS and the job-level failure must remain separately reported.

**Disposition:** the SyncBeacon fake-Ready authenticity gate remains **FAIL / RELEASE BLOCKER** on the tested exact commit. D2 implementation remains absent; Issue #49 remains P0 / OPEN / IMPLEMENTATION BLOCKED. No validator or ABI change is authorized by this evidence.


### 10.47 — Initial deployment configuration authority versus GOV-adopted G1 state

**Classification:** DESIGN-READINESS CLARIFICATION / NO TRUST-ROOT OR BOOTSTRAP EXCEPTION SELECTED. This section reconciles §§4, 10.20, 10.37, 10.39 and 10.41–10.45. It does not approve an authority key, release signer, genesis policy, trust root or production bootstrap.

#### A. Two distinct authorizations

1. **Deployment materialization authorization.** An independently governed deployment trust record and one-time release commitment may, if separately approved, bind the exact network, namespace, generation, seed outpoint/locking condition, script and policy identities, source/compiler/parameter/artifact digests, initial state outputs and a specific initial configuration commitment. Its narrow purpose is to authorize/materialize one exact deployment bundle and enforce bootstrap anti-replay. It grants no continuing authority, no Factory cursor discretion, no target selection, no SkipRound discretion, no per-round signing and no direct path for later policy changes.
2. **Application-policy authority.** The initial profile-selection policy, allowed profiles, minimum assurance floor, fallback order, target-contract versions and B1 publisher configuration are normative application rules. They do not become authorized merely because their bytes are included in a signed release message. The protocol owner must separately approve the exact genesis configuration and the rule under which that configuration may become active. A valid signature proves only what the independently pinned release policy says it proves; it cannot manufacture GOV-16/17/18 adoption or prove a PRE voting snapshot.

#### B. Permitted labels and production stop rule

- If the initial configuration has completed the frozen GOV-16/17/18 lifecycle, including the applicable snapshot, identity/completeness, decision, adoption, conformance and canonicalization requirements, it may be described as the **GOV-adopted canonical application configuration**.
- If the owner explicitly ratifies a bounded genesis-configuration path that initializes the first deployment without a completed GOV lifecycle, the state must be labelled **owner-authorized genesis configuration** (or equivalent), not a GOV-18-adopted decision. The approval must be explicit, versioned, independently pinned and limited to the exact initial namespace/configuration/rollout; it must not become a reusable release-key authority or a per-round approval mechanism.
- **No implicit exception exists.** The design text, a deployment manifest, a signature, a successful bootstrap transaction, a self-hash, a workflow run or the existence of H_A/H_G/H_F does not itself ratify that genesis path.
- Until the protocol owner has approved both (a) the exact initial configuration and (b) the normative rule authorizing it to serve as the active genesis configuration, production OpenRound must **HALT**. The one-time deployment release alone is insufficient.
- If the owner does not approve a separate genesis path, the first production configuration must instead satisfy the full GOV lifecycle before OpenRound. This choice remains open; this document does not select between the two governance routes.

#### C. Subsequent policy/configuration updates

After the initial state is established, every successor that changes the active application/profile policy must follow the canonical GOV path and its applicable proof requirements before activation. In particular:

- a vote, submitted proposal, VotingOpened marker, Haskell replay, off-chain event stream, release signature or configuration hash is not by itself an adopted canonical state;
- snapshot point, PRE census completeness, entity/credential binding, delegation cutoff, frozen voting rules, finalization, adoption, conformance and canonicalization remain distinct proof obligations where required by the normative GOV lifecycle;
- the authenticated G1 state transition must consume/continue the canonical predecessor and create one canonical successor; coupled Factory policy updates must atomically preserve the same namespace, Factory identity and round cursor under the exact paired-state predicates already specified in §§10.37–10.39 and §10.43;
- the one-time release path cannot be reused to bypass GOV validation for a later policy version, rotate a B1 publisher, add B2/B3, lower a policy floor, or alter target/profile rules.

#### D. Gate disposition

| Item | Status |
|---|---|
| One-time release commitment as deployment materialization/anti-replay mechanism | Candidate only; external root, release policy and exact bundle are not approved |
| Initial application/profile configuration and its authority | **OPEN — explicit owner decision required** |
| Calling the initial state GOV-18-adopted without full GOV lifecycle evidence | **NOT PERMITTED** |
| Subsequent policy update through canonical GOV lifecycle and applicable proof chain | Required; not implemented/qualified on Cardano |
| Production OpenRound before either an approved genesis path or full GOV-adopted configuration exists | **HALT** |

**Disposition:** the M1/Mithril proof pipeline may remain a separately scoped engineering workstream, and its absence does not prevent continued read-only D1–D4 design analysis or a bounded isolated feasibility prototype. That separation does not waive G1 authority, does not authorize a production genesis exception, and does not permit the release signer to become the governance root. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED** until the initial-config authority route, G1/G2 proof contracts, deployment root, migration policy and exact implementation handoff are approved.

### 10.48 — Owner decision: bounded Preprod-only genesis bootstrap (2027-01-01)

**Classification:** OWNER POLICY DECISION / PREPROD-ONLY GENESIS ROUTE SELECTED. This records the owner's choice of the bounded one-time bootstrap route because no community or constituted DAO currently exists. It is not implementation authorization, a production exception, a trust-root selection or evidence of GOV adoption.

#### A. Decision and rationale

The owner selects the one-time owner-authorized genesis route **only for the initial Cardano Preprod deployment**, so that a first controlled ticket-issuance pilot is not made dependent on a community and DAO that do not yet exist. Requiring the complete GOV-16/17/18 lifecycle before any first Preprod ticket would create a circular bootstrap dependency: the project would need an existing community/governance process before it could run the initial test deployment intended to help build and evaluate the project.

The initial state must be labelled **`OWNER_AUTHORIZED_PREPROD_GENESIS`** (or an equally explicit immutable label). It must not be described as community-approved, DAO-approved, GOV-18-adopted or as a production governance precedent.

#### B. Strict scope of the authorization

The selected route is restricted to:

- the Cardano **Preprod** network and one explicitly identified Preprod namespace/deployment generation;
- one exact, versioned initial configuration and deployment bundle, whose network identity, namespace, generation, profile, target, publisher identity/configuration, policy/script identities, artifacts and source/compiler/parameter digests must be fixed in the release record before materialization;
- one-time initialization/anti-replay only. The exact authorization mechanism, independently pinned trust root, release key and seed topology remain OPEN and are not selected by this decision.

This decision does **not** preselect B1 versus another profile, a publisher key, a signing algorithm, H_A/H_S/H_G/H_F topology, a token name/encoding, a datum/redeemer ABI, or any validator implementation. Those remain explicit technical/configuration decisions and proof obligations.

#### C. No continuing or per-round owner authority

The one-time authorization is not a standing founder-admin role. After the initial Preprod deployment is authenticated:

- `OpenRound` remains permissionless and automatic under the ratified Factory cursor and profile predicates;
- no founder signature, privileged per-round signer, B1 publisher approval, relayer, keeper, maintainer wallet or manual approval may be introduced for each round or ticket;
- the one-time release cannot be replayed to create another namespace/generation, replace the canonical deployment identity, rotate a publisher, change profile policy, lower an assurance floor, alter target rules or authorize successor application policy;
- any later policy change must use the canonical governance transition and its applicable G1 proof requirements once that path is implemented and operational.

The initial authorization does not become DAO authority by continued use, and later DAO formation does not retroactively convert the Preprod genesis state into a GOV-adopted decision.

#### D. Production and promotion boundary

This decision is **not** authorization for Cardano Mainnet or any production deployment. Production remains subject to the separate production gate in §10.47: no production OpenRound until the exact production configuration and its valid governance authority are independently approved and evidenced. The Preprod genesis authorization, key, release or signature must not be reused as a production trust root or governance shortcut.

Preprod ticket issuance under this route is a controlled, non-production test activity. It must not be presented as a promise of production payout, a real-value guarantee or evidence that the protocol is Mainnet-ready.

#### E. Independent technical release blockers remain

Selecting this governance route does not close D1–D4, G1/G2 or the technical findings already recorded:

- The SyncBeacon fake-Ready authenticity result in Lab #3147 remains **FAIL / RELEASE BLOCKER** on the exact tested commit. A wallet-created Ready-shaped reference without Registry validator execution or authenticated provenance must be rejected by the eventual authenticated identity/provenance predicate and by negative ledger tests.
- A successful Preprod bootstrap must prove that the relied-upon Registry identity is genuinely Factory-issued/initialized under the independently pinned deployment root; uniqueness and a matching script payment credential alone remain insufficient.
- The independent MintPolicy first-match characterization failure in #3147 remains **HARNESS_OR_SETUP_FAILURE / NO LEDGER VERDICT**. It is neither evidence of MintPolicy correctness nor a SyncBeacon explanation.
- Existing ABI, consumer-parity, migration, target-authenticity, ledger/CEK and resource-budget gates remain applicable to the exact candidate release.

Accordingly, this decision permits the team to design and verify a bounded Preprod bootstrap path; it does **not** permit ticket issuance on a candidate that still fails the SyncBeacon authenticity gate or lacks the required exact deployment/configuration proofs.

#### F. Disposition

| Item | Decision/status |
|---|---|
| Governance route for first controlled Preprod deployment | **SELECTED: bounded one-time owner-authorized genesis** |
| Label of initial Preprod policy state | `OWNER_AUTHORIZED_PREPROD_GENESIS`; not DAO/GOV-18 adopted |
| Continuing founder/admin authority | **NOT GRANTED** |
| Per-round or per-ticket privileged approval | **PROHIBITED; OpenRound remains permissionless** |
| Mainnet/production genesis exception | **NOT SELECTED / NOT AUTHORIZED; production gate remains separate** |
| Exact trust root, key, release policy, seed, identity asset, profile and initial configuration | **OPEN — technical/configuration decisions and evidence required** |
| Preprod ticket-issuance readiness | **NOT CLEARED** while SyncBeacon fake-Ready authenticity and other applicable release gates remain open |

**Disposition:** the owner has resolved the governance-route choice for the first Preprod deployment, not the implementation design or release readiness. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED** until the authenticated per-round identity/lifecycle, exact deployment authority, G1/G2 proof contracts, consumer parity, migration policy and scoped implementation handoff are approved and verified. No source, ABI, key, seed, workflow, branch topology, transaction or ledger change is authorized by this decision.

### 10.49 — Owner clarification: intermediate wallet control and address correction (2027-01-01)

**Classification:** OWNER-SUPPLIED OPERATIONAL FACT / ADDRESS CORRECTION PENDING. The protocol owner clarifies that the intermediate wallet in the Preprod bootstrap flow has always been under the owner's control; the previously supplied wallet address was incorrect. Any earlier description that implicitly treated that intermediate wallet as an unrelated third-party wallet is superseded by this clarification.

#### A. What is corrected

- The intermediate wallet is owner-controlled and may be treated as the owner's operational transaction wallet for the bounded Preprod bootstrap flow.
- The previously supplied address must not be reused as the intermediate-wallet identity.
- The corrected address has not been supplied in this clarification. No replacement address, payment credential, stake credential, key hash, wallet fingerprint or derivation path is inferred or fabricated.
- Until the corrected address is explicitly supplied and independently checked against the intended network, address-format and credential data, the exact wallet-address binding remains **OPEN**.

#### B. What is not established by wallet ownership

Owner control of the intermediate wallet clarifies who controls that operational wallet. It does not by itself establish:

- that a Registry UTxO was created by executing the Registry validator;
- that a Factory or authenticated bootstrap policy issued the per-round identity asset;
- that a Ready-shaped datum at a Registry script credential has authenticated provenance;
- that the wallet is the independently pinned deployment trust root or release-authority key;
- that any wallet signature, address or submitted transaction constitutes GOV-18 adoption.

The #3147 observation must therefore be described precisely: the local-Yaci fixture used an ordinary payment to the configured Registry script credential, without Registry validator attachment/execution or authenticated provenance, and SyncBeacon accepted the resulting Ready-shaped reference. The owner's wallet-control clarification changes the attribution of the operational wallet; it does not change those transaction facts or close the authenticity failure.

#### C. Role separation for the Preprod design

The next design revision must distinguish these roles rather than collapse them into one "wallet authority":

1. **Owner/genesis authorization:** the narrowly scoped approval of the exact initial Preprod deployment/configuration, under an independently pinned and explicitly selected trust model. Its cryptographic key/root remains OPEN.
2. **Intermediate transaction wallet:** the owner-controlled operational wallet that may fund or submit the bootstrap transaction, subject to the selected seed-spending and transaction predicates. Its corrected address is pending.
3. **On-chain bootstrap/identity predicates:** the authenticated seed/anchor/Factory/Registry state transitions and identity-token rules that must prove one canonical initialization and prevent fake or replayed state.
4. **Per-round operation:** permissionless `OpenRound` and the authenticated per-round Registry lifecycle; no founder or intermediate-wallet signature is required for each round or ticket.

The intermediate wallet must not silently become the governance root, a standing administrator, a per-round publisher authority or a privileged ticket issuer merely because it submits/funds the one-time bootstrap transaction.

#### D. Disposition

| Item | Status |
|---|---|
| Intermediate wallet ownership | **OWNER-CONFIRMED: controlled by protocol owner** |
| Previously supplied intermediate-wallet address | **INCORRECT — do not reuse** |
| Corrected address and exact network/credential binding | **OPEN — not supplied in this clarification** |
| Wallet as transaction submitter/funder | Permitted as an operational role, subject to the final bootstrap design |
| Wallet ownership as proof of Registry authenticity | **NOT SUFFICIENT** |
| #3147 SyncBeacon fake-Ready authenticity gate | **UNCHANGED: FAIL / RELEASE BLOCKER on tested commit** |
| Per-round founder/intermediate-wallet approval | **NOT GRANTED; OpenRound remains permissionless** |

**Disposition:** this clarification corrects wallet attribution only. It does not select a release key, trust root, seed topology, script identity, address, token/ABI or implementation. No source, ABI, key, seed, workflow, branch topology, transaction or ledger change is authorized by this clarification.

### 10.50 — Preprod bootstrap and on-chain proof contract (2027-01-01)

**Classification:** DESIGN-ONLY / PREPROD PILOT ACCEPTANCE CONTRACT / NO TOPOLOGY, TRUST-ROOT OR IMPLEMENTATION SELECTION. This section translates the selected `OWNER_AUTHORIZED_PREPROD_GENESIS` route (§10.48) and wallet-role correction (§10.49) into a staged, falsifiable proof plan. It does not authorize Preprod queries, wallet signatures, transactions, deployment, real ticket issuance, source/ABI changes, workflow execution or Mainnet activity. All first-stage falsification and conformance work remains local and reproducible.

#### A. Security objective and trust boundary

The pilot must establish two different facts without conflating them:

1. **One-time deployment authenticity:** the initial Preprod namespace/configuration and its anchor, G1 configuration and Factory identities were materialized under the exact owner-authorized genesis release and the independently pinned deployment trust record.
2. **Per-round Registry authenticity:** each Registry instance used for a round was created through the authenticated Factory `OpenRound` transition, is bound to the exact canonical target and authorized publisher, and carries the unique per-round identity that every relying consumer checks.

A Ready-shaped datum, a script payment credential, an ordinary wallet payment, a unique reference input, an asset name that merely looks deterministic, or an owner-controlled transaction wallet proves neither fact by itself. The #3147 fake-Ready case is the mandatory negative control: the same shape without authenticated issuance provenance must be rejected.

**Trust boundary:** the ledger can enforce the predicates encoded in the selected scripts and consumed state. It cannot determine that a release key is genuinely the protocol owner's authority merely because a signature verifies. The external deployment trust record/root (`R_D`) must independently bind the exact release authority and artifact identities. Until the issuer, custody, relying-party policy, canonical release ID and revocation/succession rules for `R_D` are explicitly approved and independently verifiable, the bootstrap result is **HALT / DEPLOYMENT AUTHORITY NOT ESTABLISHED**.

#### B. Role separation for the first Preprod bootstrap

| Role | Permitted responsibility | Explicitly not implied |
|---|---|---|
| Protocol owner | Ratify the exact one-time Preprod genesis configuration and the bounded authorization rule | No standing administrator, per-round signer, DAO/GOV-18 adoption or Mainnet authority |
| Genesis release authority | Authorize one exact versioned deployment bundle under the independently pinned `R_D` policy | Not automatically the Cardano transaction submitter, seed spender, Factory operator or future governance authority |
| Intermediate transaction wallet | Owner-controlled operational wallet may fund or submit the one-time bootstrap transaction if the selected seed predicate permits | Wallet ownership/address/signature does not prove Registry provenance or become the trust root |
| Eligible bootstrap submitter | Supply the valid release commitment and submit the exact permitted bootstrap transaction | No discretion to alter the signed bundle or create a competing canonical deployment |
| Factory | Enforce the single namespace cursor and permissionless `OpenRound` transition | No owner approval or privileged publisher action per round |
| B1 publisher (if B1 is selected in the initial config) | Perform only the publisher-bound Registry transition permitted by the adopted profile contract | Not the Registry identity issuer, genesis authority or a privileged round opener |

The intermediate wallet is owner-controlled, but its corrected address remains unknown and must not be inferred from the superseded address. The address is not needed to define these predicates. If later operational planning requires a wallet-address binding, record the corrected address and independently verify its network and credential components before using it. Do not silently use the wallet's payment key as `R_D` or the release verification key.

#### C. Phase 0 — independently verifiable release record, before any bootstrap transaction

The deployment trust record and the signed one-time release commitment are separate objects:

- `R_D` is the independently pinned authority/relying record. It identifies the authorized release-verification key or equivalent authority, its purpose and scope, and the canonical release identity accepted for the Preprod namespace/generation.
- The release commitment is the exact message authorized under that record. Its signature is evidence that the authorized release authority approved those exact bytes; the signature does not establish its own trust root.

Before any bootstrap transaction is eligible, the exact release record must bind, at minimum:

1. Cardano network = Preprod, logical namespace and deployment generation;
2. immutable release ID, schema/version and domain-separation label;
3. exact seed-spending identity and canonical seed TxOutRef, plus the seed's actual locking/authorization condition;
4. exact anchor, G1 and Factory script/policy identities, parameters, token identities and expected state addresses;
5. source commit, source-tree/artifact digests, compiler/stdlib/Plutus target, parameter serialization and reproducible derived script hashes;
6. exact initial application/profile configuration commitment, allowed profiles, assurance floor, fallback order, target-contract version and publisher identity/configuration;
7. the precise initial state-output and mint-map commitments, with no unspecified or caller-selected companion outputs;
8. the release-authority identity, key purpose, validity/revocation/succession rules and the canonical `R_D` reference.

No item above is selected by this workpaper. In particular, B1 is not silently selected as the first profile; the exact publisher, release key, seed and topology remain owner/configuration decisions. Missing, ambiguous, stale, mismatched or unpinned fields produce **HALT**, not a default.

#### D. Phase 1 — one-time atomic genesis materialization

The current H_A/H_S proposal is a feasibility candidate, not an adopted topology. Any topology taken forward must satisfy the same observable transaction contract:

- consume exactly the canonical seed input under its actual approved spending condition;
- verify the exact one-time release commitment and its domain/network/namespace/generation binding;
- create exactly one canonical anchor state, exactly one initial G1 configuration state and exactly one Factory state for that namespace/generation;
- mint only the exact authorized identity/state-token map, with quantity one for each required state identity and no extra asset names or quantities under the relevant policies;
- bind every output to its actual credential/address, inline datum commitment and network/namespace; reject a transaction that merely copies caller-supplied script hashes into datums;
- bind the exact initial configuration and Factory cursor to the same release ID and namespace/generation;
- reject partial bootstrap, duplicate state outputs, unexpected outputs/assets, seed substitution, replay, alternate release IDs and inconsistent artifact/script identities.

Under the H_A-first candidate, the initial transaction is a **mint/output-validation phase**: the anchor, G1 and Factory mint purposes cross-check the actual shared transaction context and the companion outputs. The anchor becomes a reference input only for later transitions. Do not write a circular design that requires the not-yet-created anchor as a reference input in the transaction that creates it. H_S's seed-spend candidate must remain non-circular and must check the actual spending input reference and credential; a key-locked seed that requires the owner's Cardano witness would make the owner the exclusive submitter and would not satisfy the permissionless-submission design goal.

The transaction submitter may be the owner-controlled intermediate wallet only if the selected seed-spending predicate permits it. The release signer need not submit the transaction. Conversely, a signature supplied as transaction data does not make a key-locked seed permissionless. These are separate predicates and must be tested separately.

#### E. Phase 2 — permissionless round opening and authenticated Registry issuance

After the initial state is authenticated, the first Registry is not created by an ordinary payment to a Registry script address. It must be produced by the canonical Factory transition:

1. Read exactly one authentic anchor and one current authentic G1 configuration state under the independently pinned deployment identity and current configuration commitment.
2. Consume exactly one canonical Factory state carrying its unique Factory STT; reject missing, duplicated, stale, substituted or wrong-namespace Factory state.
3. Enforce the ratified contiguous cursor: the next round is exactly `lastRound + 1`. A skipped round requires the explicit `SkipRound` transition that advances the same cursor; no implicit gap, out-of-order opening or reopening is accepted.
4. Bind the new round to the exact canonical `BeaconTarget` tuple (network, round, mainchain reference and version), selected profile, policy floor and the initial configuration commitment.
5. Mint exactly one per-round Registry identity asset for that target and create exactly one authenticated Pending Registry output at the expected Registry credential/address, with the authorized publisher fixed independently of the Pending datum creator.
6. Create exactly one continuing Factory state with the same Factory identity and cursor advanced exactly once. Preserve all unrelated Factory state/value invariants.
7. Reject a second issuance attempt for the same target, a second identity under an alternate token name, wrong quantities, unauthorized minting, wrong publisher, wrong network/round/version/mainchain reference, duplicate Registry outputs, and any attempt to create a Registry without consuming the canonical Factory predecessor.

Multiple legitimately opened round Registries may coexist. The one shared Factory cursor serializes their opening; it does not impose a single global live Registry UTxO. The exact Registry identity token policy/name encoding remains unselected.

#### F. Phase 3 — Registry lifecycle and consumer proof

The authenticated Registry identity must survive the entire lifecycle:

- **RegistryPublish:** consume exactly one authentic Pending Registry input; create exactly one continuing Registry output; preserve the identity asset and the complete Registry Value exactly; bind the actual publisher authorization to the independently fixed publisher identity; preserve round/target and all existing Beacon/Materios-context predicates.
- **Every Registry reader:** require the exact configured Registry credential/address and the exact per-round identity asset under the pinned policy, quantity exactly one, one matching reference input, fail-closed datum decoding, complete target/round equality and the required lifecycle state. No first-match behavior or script-address-only acceptance is allowed.
- **Consumers:** apply semantically equivalent identity and target predicates to the active MintPolicy, Haskell V2 BeaconRegistry/PrizeValidator consumers and Aiken V3 SyncBeacon path until each is explicitly replaced or qualified. The fact that Aiken V3 is the intended ledger implementation direction does not make the current SyncBeacon path authenticated. This section specifies a proof obligation only; it does not authorize changing V3 or any other source.
- **Value conservation:** RegistryPublish must preserve the entire Registry Value, not only the identity token or a selected asset subset. A token-presence check alone is not sufficient.

The fake-Ready negative must be repeated after the design is implemented: ordinary payment to the genuine Registry script credential with a Ready-shaped datum but without the authentic Factory-issued per-round identity must fail in every consumer. A counterfeit token attempt under a different policy, wrong token name, wrong quantity or non-canonical Factory namespace must also fail.

#### G. Local proof sequence and evidence packet — no Preprod interaction

The following sequence is the minimum pre-implementation feasibility and post-implementation conformance plan. It is not a request to dispatch CI or change source now.

| Stage | Positive local-ledger case | Mandatory negative/falsification cases | Evidence required |
|---|---|---|---|
| P0 trust-record parser/verifier | Exact authorized release and pinned artifact tuple accepted | Self-hash only; wrong key/purpose; wrong network/namespace/generation; revoked/stale release; alternate release ID | Raw record, signature bytes, verifier version, pin source and deterministic verdict |
| P1 seed gate | Exact seed and exact release-gated spend accepted by the selected seed predicate | Different seed ref/credential; missing or altered signature; replay; key-locked seed falsely called permissionless | Full transaction CBOR, purpose contexts, raw ledger result and submitter/witness attribution |
| P2 genesis bundle | One anchor + one G1 + one Factory state with exact mint maps accepted atomically | Partial bundle; duplicate state; extra policy assets; wrong datum/address/hash; two releases or competing roots | Mint maps, outputs, datum bytes, token quantities, tx hash, CEK/ExUnits and raw ledger outcome |
| P3 Factory/OpenRound | One contiguous round opens permissionlessly and creates one Registry identity | Repeated target; wrong target fields; cursor gap/replay; fake Factory/G1/anchor; duplicate output; wrong publisher | Consumed/created UTxOs, token map, exact target/config commitments, tx CBOR and raw ledger outcome |
| P4 RegistryPublish | Authorized publisher advances one Registry while preserving full Value and identity | Publisher substitution/replay; two inputs/outputs; token burn/remint; reduced/inflated/substituted Value; target mutation | Before/after full Values and datums, signer/credential evidence, tx hash and raw ledger outcome |
| P5 consumer parity | Each consumer accepts the same authentic Ready Registry | #3147 fake Ready; arbitrary token; wrong target/state; duplicates in both orders; malformed/missing datum; wrong namespace | Per-consumer acceptance vector, exact source/artifact pins, transaction CBOR, evaluator/ledger trace and JEV |
| P6 competing-root canonicality | Only the `R_D`-pinned release tuple is accepted by relying consumers | Two distinct valid-looking release IDs, seed refs and script sets for the same namespace/generation | Trust-record resolution, both release bundles, consumer verdicts and proof that the non-pinned root is rejected |

Every case must distinguish harness/setup failure from a ledger verdict. A failed evaluator call, skipped transaction or unavailable trace is **UNKNOWN / NO LEDGER VERDICT**, not a property PASS or FAIL. Preserve exact source/toolchain pins, transaction CBOR and hashes, raw evaluator/ledger outputs, CEK CPU/memory, ExUnits, collateral and minimum-ADA results, and a machine-readable JEV evidence packet. A green build or successful positive transaction alone does not clear the negative properties.

#### H. Explicit stop conditions

The Preprod pilot remains **NOT CLEARED** if any of the following is true:

- `R_D` or the canonical release identity is not independently established;
- the exact initial configuration is not versioned and owner-ratified under §10.48;
- the seed lock does not prove the approved one-time release and anti-replay predicates, or silently requires a privileged owner-only transaction witness while claiming permissionless submission;
- bootstrap can create partial, duplicate or competing canonical roots;
- Factory/OpenRound can issue a Registry without the authenticated Factory predecessor and exact per-round identity;
- a fake Ready reference, counterfeit identity asset or wrong target is accepted by any active consumer;
- RegistryPublish fails full Value/identity continuity or publisher binding;
- consumer parity, migration compatibility, target authenticity, resource budgets or exact release artifacts remain unverified;
- a test result is inferred from a harness failure or missing ledger trace.

#### I. Next bounded engineering gate

The next work item is **not** to write or deploy validators. It is to resolve the minimum owner/configuration inputs and independently falsify the topology candidate before any implementation handoff:

1. select/approve the external `R_D` issuer and relying policy, including release-key purpose, custody, canonical release ID and revocation/succession;
2. choose whether the H_A/H_S candidate is acceptable as the Preprod feasibility topology or whether H_N must be carried forward as a challenger; record the reason against competing-root and permissionless-submission requirements;
3. ratify the exact initial Preprod profile/configuration and publisher identity, without inferring B1 or any key/address from prior examples;
4. establish the actual seed lock and whether the owner-controlled intermediate wallet is merely a funder/submitter or a required witness; reject any mismatch with the permissionless-submission objective;
5. obtain the corrected intermediate-wallet address only if an exact operational address binding is needed; do not use the superseded address.

Until these inputs are resolved, the work may proceed with read-only design review and isolated local fixture design, but no source/ABI/CI/workflow/branch, key, seed, wallet signature, Preprod query, transaction or deployment action is authorized.

**Disposition:** the owner-authorized Preprod route is now translated into an end-to-end proof contract, but the trust root, release policy, seed condition, topology, initial profile/publisher and exact configuration remain OPEN. The #3147 fake-Ready authenticity gate remains **FAIL / RELEASE BLOCKER** on the tested commit. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**; no production or Preprod ticket-issuance readiness is claimed. No source, ABI, key, seed, workflow, branch topology, wallet, transaction or ledger change was made.


### 10.51 — Comparative canonicality audit: H_A/H_S versus H_N (2027-01-01)

**Classification:** DESIGN COMPARISON / COMPETING-ROOT THREAT MODEL / NO TOPOLOGY OR TRUST-ROOT ADOPTION. This section reconciles §§10.37, 10.39 and 10.43–10.45 against the selected bounded `OWNER_AUTHORIZED_PREPROD_GENESIS` direction in §10.48. It makes no source, ABI, key, seed, workflow, deployment or ledger change.

#### A. These are not three equivalent bootstrap topologies

The first distinction is compositional:

- **H_A** is the common immutable deployment-identity anchor. It gives G1 and Factory separate code/state domains while binding both to the same anchored deployment tuple.
- **H_S** is a seed-spending gate that can accompany H_A. Its purpose is to avoid the seed-address/TxOutRef self-cycle and to separate the one-time release signer from the transaction submitter. It is not a namespace root and does not replace H_A.
- **H_N** is an alternative common-script namespace identity for governance/configuration and Factory state. It removes the separate H_G/H_F hash edge, but couples those code paths under one script identity.

Therefore the meaningful comparison is **H_A + H_S + R_D** against a future **H_N + an equivalent non-circular seed/bootstrap gate + R_D**. Comparing H_A alone with H_N alone would omit the permissionless seed-spend requirement. Comparing H_S with H_N would compare different design layers.

#### B. Competing-root result

The adversary is allowed to construct two internally consistent release bundles for the same logical `(network, namespace, generation)`, with different seed TxOutRefs, release IDs and script identities. The release key may be capable of signing both. Each bundle may satisfy its own local bootstrap predicates.

| Case | H_A + H_S | H_N |
|---|---|---|
| Replay the same exact seed UTxO | The seed can be consumed only once; a second spend of that outpoint fails | Same one-shot UTxO property is achievable, but an H_N-specific spending construction is not yet specified |
| Use a different seed and a different internally consistent deployment identity | H_S can validate a second commitment if the configured release key signs it; H_A then identifies a different anchor/root | A different H_N identity can describe a separate internally consistent namespace state; no global singleton predicate is specified |
| Use the same namespace/generation but a second valid release ID | Not rejected by H_A/H_S alone; §10.45 already records this residual | Not rejected by the current H_N predicate matrix; the equivalent release/seed/root path is still missing |
| Rely on one independently approved canonical deployment record | Accept only the exact pinned release/seed/H_A/H_G/H_F tuple; reject the alternate tuple | The same relying rule could reject an alternate H_N tuple, once H_N bootstrap and consumers implement it |
| Require the ledger alone to make every alternate root impossible across different script hashes | Not established | Not established |

**Finding:** neither topology currently provides global on-chain singleton authority across different script identities. One-shot consumption protects one exact seed; it does not prevent a second seed from being funded under another eligible identity. A state-thread cursor serializes transitions inside one authenticated Factory identity; it does not serialize two unrelated Factory script hashes.

This is not repaired by making the release signature valid. A signature proves that the configured key signed a message. Unless the verifier identity, key purpose and relying policy are themselves independently trusted, a second valid signature can authorize a second internally consistent candidate. A self-hash, caller-supplied manifest, familiar script credential, unique-looking token or owner-controlled transaction wallet is not a canonical-root proof.

#### C. What R_D must mean for the bounded Preprod route

For the selected owner-authorized Preprod genesis route, the currently feasible security claim is **canonical acceptance under an independently trusted deployment record**, not an unqualified claim that the Cardano ledger makes every second root impossible.

At minimum, the one canonical `R_D` record and its relying policy must bind:

1. Exact network, logical namespace, deployment generation, schema/domain and one canonical release ID.
2. Exactly one seed TxOutRef and its actual spending credential/authorization condition.
3. The exact H_S identity if used (or the equivalent H_N seed gate), including source/artifact, compiler/stdlib, parameters and reproducible script hash.
4. The release-verification key, its one-time purpose and scope, custody/issuer, validity, revocation, compromise and succession rules. The existing Issue/V3 key is not implicitly eligible.
5. The selected H_A or H_N identity, plus every G1, Factory, Registry/profile and consumer identity required by the accepted deployment tuple; source commit, compiler/stdlib, parameters and artifact hashes must be reproducible.
6. The exact initial Preprod configuration/profile/policy and publisher identity, without relabelling an owner-authorized genesis configuration as GOV-18-adopted.
7. The rule by which all relying parties obtain and enforce the same record, and how an old root is superseded without accepting two live Factory cursors for the same logical namespace.

An off-chain record is not automatically an on-chain predicate. Any on-chain verifier that is expected to enforce this canonical tuple must have the trust anchor pinned through its own independently trusted parameters or through an already authenticated common root. An off-chain client/relayer must apply the same exact tuple and must not silently accept a self-declared alternative. Merely placing `R_D` beside a transaction or embedding an untrusted release ID in a datum does not make it authoritative.

This is a bounded one-time genesis authority, not a founder per-round signature or ongoing administrator. `OpenRound` remains permissionless only after the canonical deployment identity and initial configuration have passed their separate gates. The corrected intermediate wallet remains an operational submitter/funder role; its ownership does not confer root or Registry authority.

#### D. Feasibility ordering and falsification gate

**First candidate to falsify:** retain H_A + H_S as the first feasibility path because §§10.40–10.45 already describe its non-circular dependency order, actual seed-input binding, cross-checked H_A/H_G/H_F bootstrap and permissionless-submitter distinction. This is a testing priority only, not topology approval.

**H_N challenger condition:** do not call H_N feasibility-equivalent until it supplies and tests all of the following: (a) H_N derivation before the exact seed TxOutRef exists; (b) an H_N-locked permissionless seed spend bound to the exact one-time release and actual spending input; (c) the complete H_N bootstrap mint map and exact namespace/config/Factory outputs; (d) a canonical-root rule that rejects a second distinct release/seed/H_N identity for the same namespace/generation; and (e) role-state continuity and cost/contestion measurements comparable to H_A/H_S.

The mandatory competing-root test for either candidate creates **two distinct, internally valid release bundles** for the same namespace/generation, using different seed outpoints and different complete script-identity sets. The test must show separately:

- which bundle is pinned by `R_D`;
- that every canonical on-chain verifier and off-chain consumer accepts the pinned bundle;
- that every such consumer rejects the alternate bundle even though its local signatures, seed and state predicates are otherwise valid;
- that replay of the exact pinned seed fails;
- that root succession cannot leave both generations accepted for new rounds.

A harness/setup failure, missing Plutus trace or absent consumer binding is UNKNOWN, not proof of rejection. If the target requirement is instead **ledger-only impossibility** of a second root under a different script hash, stop the H_A/H_S and H_N selection process: first specify the already authenticated namespace root/registry or equivalent pre-existing trust path that every candidate identity must consume. None is supplied by these candidates themselves.

#### E. Disposition

- H_A + H_S is the more complete **permissionless-bootstrap feasibility candidate** in the current record; H_S is a companion seed gate, not a rival namespace topology.
- H_N remains a conceptual challenger and is not bootstrap-readiness-equivalent.
- Both depend on an independently trusted `R_D` for canonical acceptance across alternate script identities. Neither establishes global ledger-only root uniqueness.
- For the selected bounded Preprod genesis route, the defensible target is one externally approved canonical release tuple enforced by every relying party, with the residual trust in `R_D` explicit. Do not claim a stronger ledger guarantee.
- The issuer/relying policy for `R_D`, exact key/custody/revocation model, seed authorization, concrete root-pinning mechanism and generation-succession rule remain OPEN. This section does not choose them.
- No implementation or deployment handoff follows from this comparison. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**; PR #70 remains documentation-only, Draft and unmerged.


### 10.52 — R_D authentication and on-chain consumer pinning contract (2027-01-01)

**Classification:** DESIGN-ONLY / TRUST-CHAIN AND CONSUMER-PREDICATE CONTRACT / NO KEY, ABI, ROOT OR SOURCE SELECTION. This section answers how the one-time Preprod deployment trust record can be authenticated outside the chain and then made enforceable by the canonical on-chain readers. It does not authorize implementation, wallet use, Preprod queries, signatures, transactions, V3 changes or deployment.

#### A. R_D is a trust chain plus a materialized anchor, not a JSON file

Keep three objects distinct:

1. **Owner authorization record (authority):** the independently approved record that says which issuer/key or attestation authority may authorize exactly one `OWNER_AUTHORIZED_PREPROD_GENESIS` release for the named Preprod network, namespace and generation. It defines purpose, scope, validity, custody responsibility, compromise/revocation, succession and relying-party policy. It does not confer per-round, ongoing governance, Mainnet or arbitrary upgrade authority.
2. **Canonical release manifest (statement):** the exact deployment commitment, source/toolchain/artifact digests, selected initial configuration, seed reference/lock, script and policy identities, Registry/profile bindings, consumer identities and deployment transaction/output commitments. It has one canonical release ID and digest, and its exact bytes are signed/attested by the authority permitted by item 1.
3. **On-chain materialization (proof of use):** the immutable H_A anchor output and its singleton identity asset, created only by the approved one-time bootstrap predicate. Its datum commits to the release ID/digest and the deployment identity tuple. The anchor is what transactions can reference; the manifest alone is not a ledger object.

The chain is therefore:

`owner-approved authority record → authenticated issuer/key or attestation policy → exact signed release manifest → H_A one-shot mint/bootstrap → immutable H_A anchor UTxO → compile-time-pinned on-chain consumers`.

A valid signature proves only that a key signed. It does not prove that the key represents the owner, that it is authorized for this purpose, or that consumers must rely on the statement. Those bindings must come from the independently approved authority record. This is consistent with GOV-30's role separation and with C1 §§1–3/8–9: the existing self-hash result is not cryptographic authority, and GOV-30 remains a discussion draft rather than an approved issuer/key lifecycle.

#### B. Recommended bounded Preprod authority profile — decision still required

For this pilot, the narrowest defensible candidate is a **dedicated, purpose-limited Preprod Genesis authority**, independent of the existing PRE-RICH Issue/V3 key:

- scope: exactly `cardano-preprod`, one logical namespace, one deployment generation and one release ID;
- action: authorize only the one-time initial deployment bundle and the explicitly owner-approved initial configuration;
- excluded authority: no `OpenRound` signature, no RegistryPublish signer role by virtue of the genesis key, no future application-policy update, no validator upgrade, no Mainnet authorization and no continuing administrator role;
- lifecycle: exact issuer identity and key fingerprint, custodian/operator, activation point, validity, compromise response, revocation and successor procedure must be approved before reliance;
- reliance: every verifier/consumer must know which owner authorization record and trust-root version authorize this exact release.

A dedicated purpose key is the preferred risk boundary for feasibility, not a generated or selected key. The owner authorization record must bind its fingerprint to the owner-approved issuer identity and role. Do not reuse `ISSUE_AUTHORITY_PUBLIC_KEY` by implication: the existing key is application-specific, and it is a parameter of the current V3 carrier identity. A wallet address or the operational intermediate wallet is not a substitute for this issuer/key binding.

The release encoding, signature scheme, attestation provider, key custody and approval mechanism remain unselected. The off-chain manifest must have deterministic canonical bytes and a stable digest; the on-chain release commitment needs a bounded, versioned representation and golden test vectors. C1's canonical-JSON rule is useful for the evidence envelope but does not, by itself, select the Plutus/Aiken message serialization.

#### C. Candidate on-chain pin: H_A identity + exact anchor asset, not a caller-supplied address

For the existing H_A multi-purpose candidate, the simplest enforceable pin is the exact pair:

- expected H_A payment/script credential (and, in the documented multi-purpose form, its minting policy ID if the same script hash is used for both purposes);
- exact anchor asset unit `T_A = P_A || tokenName_A`, quantity exactly one.

If the final implementation separates the anchor minting policy from its spending validator, the consumer must pin both identities explicitly: the minting policy/token unit that authenticates issuance and the spending credential/address that enforces anchor immutability. Do not assume policy ID equals payment credential unless the selected multi-purpose construction actually makes them equal.

Each canonical on-chain consumer must receive the expected anchor identity as an immutable compile-time parameter (or equivalent constant fixed by its approved script artifact); it must not accept `H_A`, `T_A`, a root address, a release ID or a key supplied only through a redeemer, datum, environment variable or transaction builder. For every transaction that relies on the deployment, the consumer must:

1. find **exactly one** reference input at the pinned H_A credential carrying exactly one unit of the pinned `T_A`;
2. fail closed on missing, duplicate, malformed, hashed-without-witness or contradictory anchor datum;
3. decode and compare network ID, namespace, generation, schema/version, canonical release ID and manifest digest;
4. verify that the anchor's committed component tuple matches the expected G1, Factory, Registry, profile/publisher and consumer identities relevant to that transition;
5. reject a copied datum without the actual pinned anchor asset, a token under another policy/name, a token at another credential, an alternate H_A with a self-consistent datum, or a stale/superseded generation.

A reference input does not execute H_A's spending validator. Authentication comes from the combination of (a) consumer-side compile-time pinning of the H_A identity, (b) the exact asset minted under that pinned one-shot policy, (c) H_A's successful bootstrap predicate and (d) H_A's immutable spend rule. Consumers must check the actual asset and datum; credential-only matching is insufficient.

The root datum or its committed release digest must cover the exact approved source commit, compiler/stdlib, parameters and artifacts for the components. H_A need not take downstream script hashes as compile-time parameters: the hashes can be derived after H_A itself is deterministically known and committed as release data in the atomic bootstrap. This preserves the acyclic `H_A → H_G/H_F → Registry/profile/consumer artifacts` order described in §10.37. The exact on-chain datum encoding and component list remain subject to a separate ABI decision.

#### D. Registry and per-round identity predicate under the pinned root

Pinning H_A is necessary but not sufficient for a Registry read. Each consumer must also prove that the particular Registry reference belongs to the exact round opened by the anchored Factory:

- the anchor commits to the canonical Factory policy/credential and Registry credential for this deployment;
- the Registry reference is at the anchored Registry credential and carries exactly one per-round identity asset minted under the anchored Factory policy, with the token name/round encoding fixed by a future ABI decision;
- the Registry datum is well-formed and binds the same network, namespace, generation, round, target, profile and policy version as the spending ticket/transition;
- exactly one Registry reference satisfies the full credential + asset + datum predicate; a credential-only first match or a datum-only Pending search cannot qualify;
- Factory `OpenRound` creates the per-round identity and Pending Registry atomically from the unique Factory predecessor; RegistryPublish authenticates that predecessor-issued identity and preserves the exact identity asset and full Registry Value in its unique continuation. No burn/remint, substitution, duplicate continuation or Value mutation is accepted.

This gives a two-level proof: H_A answers **which deployment is canonical**; the Factory-issued round asset answers **which Registry state is canonical for this round**. Neither check replaces the other. The Factory cursor remains the single namespace cursor; B1/B2/B3 do not gain separate cursors.

#### E. Consumer impact audit — current source is not yet compliant with this contract

The current inspected source shows concrete gaps. These are findings about the fetched source, not a request to modify it in this task:

| Consumer/path | Present behavior observed | Required future gate |
|---|---|---|
| `plutus/MintPolicy.hs` | `readRegistry` filters by `regHash` payment credential and returns the first matching reference; the script is parameterized by `regHash`, but no H_A/T_A root check or per-round Factory identity check is present in this reader. [Source](https://github.com/LiberoNuvola/Immortal-Protocol/blob/agent-b/beaconregistry-d1-d4-readiness-2026-12-26/plutus/MintPolicy.hs#L243-L271) | Pin the exact H_A/T_A and require the anchored Factory-issued round asset; enforce uniqueness of the full predicate, not first-match selection. |
| `plutus/PrizeValidator.hs` | `readRegistry` likewise returns the first reference at `regHash`; `mkValidator` takes `regHash` as a compile-time parameter but does not pin the H_A/T_A anchor. [Source](https://github.com/LiberoNuvola/Immortal-Protocol/blob/agent-b/beaconregistry-d1-d4-readiness-2026-12-26/plutus/PrizeValidator.hs#L533-L550) | Require the same H_A/T_A and per-round asset/datum predicate for SyncBeacon; preserve the protected V3 boundary and prove parity only through an explicitly authorized migration. |
| `plutus/BeaconRegistry.hs` | `RegistryPublish` is authorized by the datum's relayer PKH and checks a unique continuing Registry datum, but this validator has no H_A parameter or Factory-issued identity-token/whole-Value conservation check in the inspected implementation. [Source](https://github.com/LiberoNuvola/Immortal-Protocol/blob/agent-b/beaconregistry-d1-d4-readiness-2026-12-26/plutus/BeaconRegistry.hs#L55-L207) | Require the pinned anchor and exact pending round identity; preserve the complete Registry Value, including the identity asset, through one continuation. |
| Aiken SyncBeacon transaction path | `registry_reference_matches` checks only payment credential; `read_registry` enforces one matching reference and fail-closed datum decode, while its source comment explicitly says this does not authenticate provenance. [Source](https://github.com/LiberoNuvola/Immortal-Protocol/blob/agent-b/beaconregistry-d1-d4-readiness-2026-12-26/poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak#L25-L55) | Add the same root + round-asset predicate in an authorized consumer migration. No V3 source or ABI change is authorized by this document. |
| `src/mint.ts` | The off-chain builder queries the configured Registry address and selects a Pending datum for the requested round; it optionally checks `RELAYER_PKH`, but not the anchored root asset or Factory-issued per-round asset. [Source](https://github.com/LiberoNuvola/Immortal-Protocol/blob/agent-b/beaconregistry-d1-d4-readiness-2026-12-26/src/mint.ts#L318-L370) | Resolve the approved R_D first, then require the exact H_A anchor and per-round identity; reject absent, duplicate or unrecognized root/token data before constructing a transaction. |

The existing parameter `regHash` in the Haskell mint/prize consumers is a useful precedent for compile-time identity pinning, but it pins only a Registry script hash. It does not authenticate how that Registry was initialized, who issued its round identity, or whether the same root is used by every consumer. Adding H_A/T_A parameters changes the parameterized script identities and therefore requires explicit address/hash rebinding, migration evidence and consumer-parity tests.

**Protected V3 boundary:** no V3 source, parameter, datum, redeemer, script hash, Reveal behavior or deployment configuration is changed here. The Aiken path must not be described as satisfying this contract until the exact authorized implementation is independently shown to enforce it. If that cannot be established without changing protected V3 semantics, the new Registry/profile path remains blocked for that consumer; do not silently weaken the root predicate or claim cross-consumer parity.

#### F. Required proof vectors before any implementation handoff

1. **Authority:** owner authorization record absent, wrong issuer/key fingerprint, wrong purpose, wrong network/namespace/generation, expired/revoked key, wrong relying-policy version or untrusted attestation issuer → reject.
2. **Manifest:** modified canonical bytes, non-canonical encoding, duplicate fields, alternate release ID, wrong seed TxOutRef, wrong H_A/H_G/H_F/Registry/consumer digest, wrong initial configuration or superseded generation → reject.
3. **Anchor bootstrap:** exact approved seed/release creates exactly one H_A/T_A anchor and the complete committed initial component bundle → accept; copied datum, ordinary wallet payment, wrong token policy/name/quantity, duplicate anchor, competing release or missing companion state → reject.
4. **Anchor reference:** exact pinned H_A/T_A reference with correct datum → accept; missing, duplicate, wrong credential, arbitrary NFT, token moved to another output, malformed datum or a second self-consistent H_A root → reject.
5. **Round identity:** correct anchored Factory policy mints exactly one token for the exact namespace/round and one Pending Registry → accept; arbitrary token, wrong round/name, token under another policy, duplicate Registry, credential-only match, copied datum or wrong target/profile → reject.
6. **RegistryPublish:** authentic Pending input yields exactly one continuation retaining the same round identity and complete Registry Value → accept; identity burn/remint/substitution, Value mutation, duplicate continuation, stale target or unauthorized publisher → reject.
7. **Cross-consumer parity:** MintPolicy, PrizeValidator, RegistryPublish, Aiken SyncBeacon and off-chain selector all accept the same pinned root/round pair and reject the same alternate root/round pair. A harness/setup failure, skipped consumer, unavailable trace or unexecuted validator is UNKNOWN, not a pass.
8. **Competing roots:** construct two fully valid signed manifests and bootstrap bundles for the same namespace/generation, with different seed outpoints and different H_A identities. Every canonical consumer compiled for release A must accept A and reject B. A consumer compiled for B is a different deployment identity and must not be allowed into the canonical relying set.
9. **Succession:** superseding a generation must bind the old root, final old Factory cursor, new root and transition policy; no relying consumer may accept both roots for new rounds. The succession mechanism remains OPEN.

#### G. Disposition and next decision boundary

- Recommended feasibility shape: **owner-approved, purpose-limited Preprod Genesis authority → canonical release manifest → H_A singleton/immutable anchor → compile-time-pinned consumers → Factory-issued per-round identity asset**.
- This is a candidate contract, not owner approval of a key, attestation service, root product, seed lock, H_A implementation, token encoding or migration topology.
- The owner has selected the bounded Preprod genesis route, but the owner-to-issuer/key binding, relying authority, key custody/lifecycle and exact R_D verification mechanism remain OPEN under GOV-30.
- C1 remains a non-normative evidence contract; its current self-hash state is not deployment authority.
- No current consumer is qualified by this design text alone. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**.
- No Aiken/Haskell/TypeScript source, ABI, V3 behavior, workflow, branch topology, wallet, key, seed, transaction, Preprod deployment or ledger state was changed.


### 10.53 — Owner Authorization Record: mandatory content and verification rules (2027-01-01)

**Classification:** DESIGN-ONLY / RECORD CONTRACT / NO TRUST-ROOT, KEY, SIGNATURE SUITE OR ISSUER SELECTION. This section defines the content and checks required for the one-time `OWNER_AUTHORIZED_PREPROD_GENESIS` authorization selected in §10.48. It is not itself an authorization record, signature, governance decision, or implementation artifact. All identity, key and lifecycle values below remain unset until explicitly approved.

#### A. Separate the trust anchor, the Owner Authorization Record and the Release Manifest

The record must not authenticate itself. Use three distinct layers:

1. **Owner trust anchor (`R_O`):** the independently established trust descriptor that identifies the project-owner authority permitted to approve this bounded genesis class. It includes a stable authority identifier and the exact public-key fingerprint or externally governed verification-policy identity accepted for that role. The mechanism by which relying parties independently acquire and pin `R_O` is a prior decision. A fingerprint written only inside the record, a self-hash, the current GitHub branch, a repository account name, a wallet address or a signature verified with a key supplied by the same record is not an independent trust anchor.
2. **Owner Authorization Record (`OAR`):** a signed, immutable delegation/approval statement. It identifies the owner authority, grants exactly one narrowly scoped Preprod genesis authorization, and binds the exact Genesis Release authority, release ID and release-manifest digest. It contains no wildcard permission to authorize later releases.
3. **Canonical Release Manifest (`RM`):** the detailed signed deployment statement whose digest is named by the OAR. It binds the exact seed, H_S/H_A (or any later explicitly approved alternative), G1/Factory/Registry/profile/consumer artifacts, initial configuration, mint/output maps and expected materialization. The RM cannot expand the scope granted by the OAR.

Candidate chain:

`independently pinned R_O → owner-signed OAR → one Genesis Release key authorized by OAR → exact RM signed by that key → one-time bootstrap → immutable H_A anchor → pinned consumers`.

The owner signature establishes the owner's approval only if `R_O` already establishes who the owner authority is and why that authority is entitled to approve this class. The Genesis Release signature establishes only that the delegated release key signed the exact RM. Neither signature, alone or together, authorizes a different release ID or scope.

#### B. Mandatory OAR fields

The canonical OAR body must contain the following fields. Exact wire names and serialization remain open; the semantics and rejection conditions are mandatory.

| Field group | Required content | Validation rule |
|---|---|---|
| Record identity | Record type, schema version, unique record ID, sequence/version, canonical body digest | Unknown schema, duplicate ID/version or non-canonical bytes reject |
| Owner principal | Stable project-owner authority ID, authority class, scope of owner mandate and source of that mandate | A display name, GitHub login or wallet address without an independently approved identity binding is insufficient |
| Owner trust anchor | `R_O` ID/version, owner-authority key ID/fingerprint or trust-policy ID, algorithm/profile, validity and exact verification reference | Must match a trust anchor pinned independently of this OAR; absent or ambiguous anchor means HALT |
| Genesis delegate | Genesis Release issuer ID, key ID/fingerprint/public-key or attestation identity, permitted signature purpose and custody/operator responsibility | Must be an explicit, purpose-limited delegate; no implicit reuse of Issue/V3 or intermediate-wallet identity |
| Authorization class | Exactly `OWNER_AUTHORIZED_PREPROD_GENESIS` | No Mainnet, production-wide, general deployment, governance, upgrade, pause, recovery or per-round authority |
| Scope | Network name and network ID, namespace, deployment generation, exact release ID | Exact equality required; wildcard network, namespace, generation or release is forbidden |
| One-time limit | Maximum successful bootstrap count = 1; exact authorized action = materialize the named release bundle | A second release, second seed, second generation or different bundle requires a new independently authorized record and cannot inherit this permission |
| Release commitment | Exact RM digest, canonicalization profile/version and digest algorithm; exact signed-message domain and schema/version | Any byte/content change changes the digest and invalidates the authorization |
| Initial configuration | Exact initial configuration/profile/policy commitment and publisher identity, plus an explicit status label `OWNER_AUTHORIZED_GENESIS_NOT_GOV_ADOPTED` unless GOV-18 adoption has independently completed | The OAR may authorize only the owner-approved initial configuration; it may not claim that a vote or GOV-18 transition occurred |
| Seed and bootstrap | Exact seed TxOutRef, actual expected seed-lock credential/condition, H_S artifact identity if used, and the exact bootstrap/mint/output map commitment | Unknown seed, caller-selected seed or unpinned seed condition means HALT; key-locked seed must be labelled exclusive-submitter, not permissionless |
| Component inventory | Exact source commit, compiler/stdlib, parameter digests, script/policy identities and artifact hashes for H_A/H_G/H_F/Registry/profile and every required consumer; exact network addresses and token units once selected | All identities must be reproducible; an address copied from a manifest is not proof of artifact identity |
| Relying policy | OAR verification-policy ID/version, allowed relying parties/consumer set and the required distribution/pinning method for `R_O`, OAR and RM | A consumer may not substitute a different trust policy, accept a self-declared root or omit a required consumer from the canonical set |
| Effective interval | Explicit activation rule and, where used, validity bounds with a named time/chain-point interpretation | Host wall-clock time alone is not authoritative; ambiguous validity or activation means HALT |
| Lifecycle | Revocation, suspension, compromise, retirement, supersession, historical verification and successor-policy identifiers | Missing lifecycle semantics means the authorization is not usable for bootstrap |
| Evidence trail | Exact owner-approval evidence reference, record publication reference, signer/custody evidence, verification report digest and immutable audit references | Evidence must be resolvable and attributable; a URL or structural reference alone is not evidence verification |

The OAR signature envelope must separately identify the signing key ID, signature suite, signed-body digest and signature bytes. Do not include the signature bytes in the body digest being signed. The canonicalization and signature suite are not selected here; they must be fixed before any signer or verifier is implemented.

#### C. Required authority roles and separation

The bounded candidate uses these logical roles:

- **Owner authority:** approves the OAR under the independently pinned `R_O`. Its authority is limited to this one genesis class and exact release.
- **Genesis Release authority:** signs the one RM named by the OAR. It cannot change the approved configuration, seed, artifacts or release ID. A dedicated purpose-limited key is the preferred design boundary, but no key has been generated or approved.
- **Custodian/operator:** protects and operates the respective signing material. Custody does not itself confer authority to approve or expand the release.
- **Bootstrap submitter/funder:** submits the on-chain transaction and supplies required funds/witnesses. The previously clarified intermediate wallet is an operational wallet role only; it is not automatically the owner authority, genesis issuer, Registry publisher or per-round administrator.
- **Relying party/verifier:** resolves the independently pinned `R_O`, verifies OAR and RM, checks lifecycle state and exact scope, then decides whether the named bootstrap is admissible.
- **On-chain validators/consumers:** verify the exact release commitment and immutable identities available to their predicates. They must not treat a wallet signature, repository URL or arbitrary datum field as a substitute for their pinned script/token predicates.

The Owner and Genesis Release roles should use distinct purpose keys unless a separate explicit decision accepts a combined role and its larger compromise domain. Role separation is a design recommendation, not an already adopted requirement or a selected cryptographic profile. If roles are combined, the OAR must state that combination explicitly and the owner must accept its risk.

#### D. Verification algorithm and fail-closed state machine

A relying verifier must perform the following sequence in order:

1. Resolve `R_O` from its independently configured trust source. If that source is unavailable, ambiguous, changed without an authenticated succession, or inconsistent with the verifier's pinned version, return **UNVERIFIABLE / HALT**.
2. Verify the OAR canonical bytes and owner-authority signature against the exact `R_O` identity, key purpose, scope and validity.
3. Verify that the OAR's genesis delegate identity is exact and that its purpose is limited to the named Preprod release.
4. Verify the OAR lifecycle state at the relevant authorization/activation point. A revoked, suspended, compromised or superseded OAR cannot authorize a new bootstrap.
5. Resolve the exact RM named by the OAR. Recompute its canonical digest and verify the Genesis Release signature under the exact delegated key.
6. Compare every RM field against the OAR scope: network, namespace, generation, release ID, seed TxOutRef/lock, initial configuration digest, artifact/component tuple, mint/output map and maximum one-time use.
7. Independently re-derive the relevant script/policy identities from source commit, compiler/stdlib, parameters and artifacts. Reject mismatches; do not infer script identity from source URL or declared hash alone.
8. Verify the one-time seed and bootstrap transaction evidence, then verify the exact materialized H_A/T_A identity and anchor datum before treating the deployment as instantiated.
9. Require every canonical relying consumer to enforce the same pinned H_A/T_A and per-round Factory identity. A successful off-chain OAR check does not repair an on-chain consumer that accepts a fake Ready reference.
10. Record the verification-policy version, OAR/RM digests, trust-root version, activation/chain point and result so a historical verifier can reproduce the decision.

State labels must be derived from authenticated records/events, not mutable self-asserted JSON fields:

- `DRAFT`: incomplete; no reliance.
- `APPROVED_UNUSED`: OAR and RM pass, but exact bootstrap has not been consumed; one attempt may be submitted.
- `CONSUMED`: exact authorized bootstrap materialized; the genesis key has no further authority under this record.
- `SUSPENDED`, `REVOKED`, `SUPERSEDED`: no new bootstrap may rely on the record; transition semantics must be authenticated and auditable.
- `UNVERIFIABLE`: required trust or lifecycle evidence is missing or cannot be checked; HALT.

The transition from `APPROVED_UNUSED` to `CONSUMED` must be bound to the exact seed outpoint and successful materialization evidence. A failed or ambiguous transaction result must not be interpreted as consumption or as permission to try a different seed. Recovery from an uncertain submission requires independent chain observation and exact transaction/output verification.

#### E. Revocation, compromise and historical limits

The OAR must distinguish revocation before bootstrap from events after the anchor is materialized:

- **Before bootstrap:** revocation/suspension of `R_O`, the owner signer, delegated Genesis Release key or OAR blocks the bootstrap. No alternative key or release may be substituted without a newly authorized OAR.
- **After bootstrap:** the Genesis Release key is consumed for its one-time purpose and must not be able to authorize `OpenRound`, RegistryPublish, policy updates or further deployments. Revoking that key does not automatically erase or invalidate an already materialized anchor.
- **Compromised root or disputed genesis:** an immutable H_A anchor cannot be assumed to disappear or self-revoke. A separate authenticated emergency halt/succession path is required to stop new rounds or replace the deployment. That path is still OPEN and must not be invented as an administrator override.
- **Historical verification:** retain the exact OAR/RM bytes, signatures, trust-root version, key validity/revocation evidence, source/toolchain pins and chain-point materialization proof. A signature that verifies today does not by itself prove that the signer was authorized at the relevant historical point.

If the owner root is compromised, a transition signed only by that compromised root is not sufficient. GOV-30's independent governance-transition option or another previously approved recovery authority would be needed. That recovery authority does not currently exist as an adopted protocol mechanism. Until it is specified, the system must prefer HALT over silently trusting a successor supplied by the compromised authority.

#### F. Mandatory negative tests

| Test | Adversarial case | Required result |
|---|---|---|
| OAR-01 | OAR self-hash valid but `R_O` not independently pinned | Reject / HALT |
| OAR-02 | Correct signature under key not bound to approved owner identity | Reject |
| OAR-03 | Genesis delegate key has wrong purpose, scope or fingerprint | Reject |
| OAR-04 | OAR for another network, namespace, generation or release ID | Reject |
| OAR-05 | RM bytes changed after OAR approval, including one artifact, seed, config or output-map field | Reject |
| OAR-06 | More than one release/seed/bootstrap is presented under a one-use OAR | Reject |
| OAR-07 | Existing Issue/V3 key or intermediate wallet is presented as the Genesis authority without explicit approval | Reject |
| OAR-08 | OAR is expired, suspended, revoked, compromised or superseded at the relevant point | Reject / HALT |
| OAR-09 | Genesis key signs a second manifest with another seed or H_A identity for the same namespace/generation | Reject as noncanonical |
| OAR-10 | Consumer trusts an OAR URL or manifest field but does not pin the exact H_A/T_A | Reject / UNKNOWN, never pass |
| OAR-11 | Bootstrap succeeded but materialized anchor, token, datum or component tuple differs | Reject; do not mark CONSUMED as valid deployment |
| OAR-12 | Revocation/succession state cannot be reconstructed at the relevant chain point | UNVERIFIABLE / HALT |

#### G. Values intentionally left unset and next approval boundary

The following cannot be inferred from existing source or from the owner's selection of the bounded Preprod route:

1. The stable identity of the owner authority and the independent source used to authenticate it (`R_O`).
2. The owner-root public-key fingerprint or accepted external attestation-policy identity.
3. The Genesis Release issuer/key identity, fingerprint, algorithm and custody/operator.
4. Whether Owner and Genesis Release roles are distinct or explicitly combined.
5. The canonicalization, signature and trust-policy versions.
6. The relying-party set and the independently configured distribution/pinning source for the OAR/RM.
7. The exact namespace, generation, release ID, seed TxOutRef and seed-lock condition.
8. The exact initial configuration/profile/publisher commitment.
9. The authority's revocation, compromise, emergency halt and generation-succession mechanism.

No field in this list has a default value. Missing any value required by the selected profile leaves the OAR in `DRAFT` and the bootstrap at **HALT**. The first actual owner approval must bind an exact OAR digest; a general statement that “the owner authorizes Preprod” does not authorize an arbitrary release manifest.

**Disposition:** §10.53 is a record-content and verification contract only. It does not instantiate `R_O`, approve an issuer/key, choose a signature algorithm, select H_A/H_S, approve a seed or publisher, authorize consumer migration, or unblock Issue #49. No source, ABI, V3, workflow, wallet, key, seed, signature, Preprod query, transaction or deployment was changed.


### 10.54 — Recommended R_O enrollment: dual-channel owner binding (2027-01-01)

**Classification:** AGENT A RECOMMENDED TRUST-ENROLLMENT PROFILE / OWNER APPROVAL OF METHOD RECORDED IN CHAT, BUT CRYPTOGRAPHIC ENROLLMENT NOT YET COMPLETE. This section converts the authorization to proceed into one concrete, bounded candidate for authenticating the initial Owner Trust Anchor. It does not claim that the owner has already supplied either signature, does not create or select a wallet/key, and does not authorize a release, bootstrap, transaction or deployment.

#### A. Selected candidate: bind the repository owner identity to an owner-controlled Cardano address

For the one-time Preprod genesis pilot, use two independent proof-of-possession channels over the **same canonical Owner Root Binding Statement (ORBS)**:

1. **GitHub owner channel:** a user-controlled GPG or SSH signing key, registered to the repository-owner GitHub account, signs a commit containing the exact ORBS bytes. GitHub must report the signature as cryptographically verified; author and committer must both resolve to the repository-owner account ID. A GitHub web-flow signature or bot-generated commit is not accepted as the owner's personal-key proof.
2. **Cardano wallet channel:** the owner-controlled Shelley address signs the same ORBS digest using CIP-8 `COSE_Sign1` message signing. Verification must validate the COSE signature, public key, algorithm and the protected full-address binding against the exact claimed address.

The two signatures bind the GitHub project-owner identity to the Cardano address. Neither channel is sufficient alone. This is an owner self-bootstrap with an explicit two-channel reliance assumption, not DAO/community consensus, a legal identity assertion, or a trustless decentralized identity system.

#### B. GitHub identity values already observed — exact scope

The repository metadata currently reports:

- Repository: `LiberoNuvola/Immortal-Protocol`
- Immutable GitHub repository ID: `1010938083`
- Repository-owner login: `LiberoNuvola`
- Immutable GitHub user ID: `211559156`

Evidence: [repository metadata](https://api.github.com/repos/LiberoNuvola/Immortal-Protocol). These numeric IDs are platform identifiers, not a claim about the owner's civil/legal identity. The relying policy trusts GitHub as the identity provider for the mapping of the account ID to the repository-owner role; that platform dependency must remain explicit.

**Current signature-status check:** commit [`9f020bc287df91c5433a19ca1a3aab8eda57b664`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/9f020bc287df91c5433a19ca1a3aab8eda57b664), which added §10.53, reports `verification.verified=false`, `reason=unsigned` in the GitHub commit API. Its author/committer account metadata is not a personal signature. It is expressly **not** accepted as the GitHub channel proof for `R_O`.

A future qualifying GitHub proof must use the owner's own GPG or SSH signing key registered to this account. GitHub's documented `Verified` state means the signature was cryptographically verified against a key associated with the account; a web-interface commit may instead be signed by GitHub's `web-flow` key, which is not the personal-key proof required here. The exact public-key fingerprint must be recorded in `R_O`; a mutable login string alone is insufficient. See [GitHub signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification).

#### C. Cardano channel: proof of address control without a transaction

The owner must nominate the exact owner-controlled **Preprod Shelley address**. No previously supplied wallet address is copied into this record because it was expressly corrected as wrong and no replacement has yet been supplied.

The nominated wallet signs only the ORBS message using CIP-8. CIP-8 defines a COSE-based signature over arbitrary data; its verification model requires checking the signature algorithm and, for Shelley addresses, binding the public key to the full address in the protected header. The wallet signature proves control of the corresponding address/key at signing time. It does not by itself prove the human identity of the owner or the authority of the GitHub account.

The operation is message signing only: no transaction, UTxO spend, fee, seed phrase or private-key export is required. The owner must review the exact message in the wallet before signing. Never ask the owner to disclose a recovery phrase, private key or signing key.

References: [CIP-0008 — Message Signing](https://cips.cardano.org/cip/CIP-0008), especially the `COSE_Sign1` structure and address/public-key verification discussion; [Cardano glossary — CIP-8](https://cardano.org/glossary/cip-8/).

#### D. Canonical Owner Root Binding Statement

The ORBS is a small, versioned, deterministic UTF-8 statement. It is not the later Owner Authorization Record and does not contain the deployment Release Manifest. Its purpose is only to bind the project-owner platform principal to the nominated Cardano address for the bounded authority class.

The eventual message shape is:

```text
IMMORTAL-OWNER-ROOT-BINDING-v1
repository=LiberoNuvola/Immortal-Protocol
repository_id=1010938083
github_owner_id=211559156
network=cardano-preprod
authority_class=OWNER_AUTHORIZED_PREPROD_GENESIS
cardano_address=<exact owner-controlled Preprod Shelley address>
record_id=<unique enrollment record identifier>
nonce=<fresh cryptographically random challenge>
```

Normative encoding rules for this pilot candidate:

- UTF-8, no BOM, LF line endings, exact field order shown, no duplicate/unknown fields, no trailing whitespace, one final LF.
- `cardano_address` must be the exact owner-confirmed address; no address is inferred from a wallet nickname or previous incorrect value.
- `record_id` and `nonce` are generated once for the enrollment attempt. The nonce must be cryptographically random and at least 256 bits; a fixed string, timestamp alone or reused challenge is invalid.
- Compute SHA-256 over the exact ORBS bytes. The GitHub-signed commit must contain those exact bytes and the digest; the CIP-8 payload must sign the exact ORBS bytes (or the explicitly versioned digest-only profile if the wallet's message-size constraints require it). The final profile must choose one representation and golden test vectors before signing.
- Both proof artifacts must resolve to the same ORBS digest. Any change to address, account ID, scope, record ID or nonce requires a new statement and both signatures.

Do not create a real challenge, publish a wallet address or ask for a wallet signature until the owner has supplied/confirmed the correct address and the exact message bytes are ready for inspection.

#### E. Trust interpretation and limits

The resulting `R_O` is the tuple:

`(repository_id, github_owner_id, github_signing_key_fingerprint, Cardano Preprod address, CIP-8 verification key/address binding, ORBS digest, authority_class)`.

Reliance requires all of the following:

- GitHub resolves the exact repository and owner IDs, and the personal Git signing key was verified for the owner account at the relevant approval point.
- The ORBS commit is genuinely signed by that personal key, with the expected author/committer account identity.
- The CIP-8 signature verifies over the same ORBS bytes, and the protected address/public-key relation matches the nominated address.
- The ORBS scope is exactly `OWNER_AUTHORIZED_PREPROD_GENESIS`; no Mainnet, general governance, per-round, RegistryPublish, policy-update or upgrade authority is implied.
- The OAR references this exact `R_O` tuple and both proof artifacts. The Genesis Release key remains separate and can sign only the RM explicitly delegated by the OAR.
- The exact `R_O` tuple/digest is distributed and pinned by relying parties before use. A self-published ORBS or OAR URL is not enough; each relying party must independently retrieve/verify both channels and pin the resulting tuple.

This model still trusts GitHub's account/key association and the Cardano wallet's signature implementation; it does not prove a legal identity, protect against simultaneous compromise of both channels, or create a community/DAO decision. Those limitations are acceptable only as an explicit, one-time owner-authorized Preprod genesis assumption. They must not be hidden behind the label “decentralized”.

#### F. Revocation and recovery boundary

- If either channel is revoked, disputed or cannot be historically verified before bootstrap, the enrollment is `UNVERIFIABLE` and genesis HALTs.
- If either key is suspected compromised, do not accept new OARs under the affected `R_O`.
- After `R_O` is activated, replacing either identity requires a separately approved succession record and a fresh proof over the successor ORBS. The existing record does not authorize silent rotation.
- If one channel is unavailable or compromised and no independently approved recovery authority exists, HALT. Do not let the remaining single channel replace it.
- Historical verification retains the exact signed ORBS bytes, both signature artifacts, GitHub verification record/time, public-key fingerprint, wallet address/public key, lifecycle evidence and the root-policy version.

GitHub's persistent signature-verification record is historical evidence of verification at a point in time; GitHub documents that it can remain marked verified after a signing key is later revoked or expired. Therefore a `Verified` badge alone is not a current revocation/status check. The OAR verifier must separately check the key lifecycle and historical authorization policy. See [GitHub persistent signature verification](https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification#persistent-commit-signature-verification).

#### G. Enrollment state and next executable boundary

The verified evidence currently available is:

- GitHub repository ID and owner account ID: **observed**.
- A user-controlled personal GPG/SSH signature on an ORBS: **not supplied**.
- Correct owner-controlled Preprod address: **not supplied**.
- CIP-8 signature over the ORBS: **not supplied**.
- Complete `R_O` enrollment: **NOT ESTABLISHED**.

Therefore `R_O` remains `DRAFT / UNVERIFIABLE`; no OAR may be issued and no Genesis Release manifest may be treated as authorized yet.

**Single next input required:** the exact owner-controlled Preprod Shelley address to bind into the ORBS. This is a public address, not a seed phrase or private key. After receiving it, the next safe deliverable is the exact human-readable challenge and digest for owner review; the owner then signs it with CIP-8 and produces the personal-key-signed GitHub proof. Do not submit a transaction.

**Disposition:** this is the recommended two-channel owner-root enrollment profile based on the authorization to proceed. It does not claim that `R_O` exists yet and does not authorize actual signing, bootstrap or deployment. Issue #49 remains **P0 / OPEN / IMPLEMENTATION BLOCKED**. No source, ABI, V3, workflow, wallet, key, seed, signature, Preprod query, transaction or deployment was changed.


### 10.55 — Owner-selected Preprod wallet resolved from prior tUSDM ledger provenance (2027-01-02)

**Classification:** OWNER ADDRESS IDENTIFICATION / HISTORICAL PUBLIC LEDGER CORROBORATION / NO SIGNATURE OR DEPLOYMENT AUTHORITY YET. This section supersedes §10.54.G's statement that the correct wallet address was not yet supplied. The owner identified the intended address by reference to “the last address that received the tUSDM we used”; the exact address below was resolved against the existing Preprod ledger-provenance records. The address is a public Shelley address; no private key, seed phrase or signing material was requested or observed.

#### A. Resolved address

```text
addr_test1qp5lufttvlv0zxpz5d9j2z4chgn3hhkm2y76lx0xrzmtez2vdw4kh93zkwpqapr6nnnu5q8aakyr76ks9cl40wvaf96sqdraw4
```

#### B. Corroborating evidence

- The read-only `B4-IO6-ledger-provenance.json` evidence dated 2026-12-31 records the B1 Pool creation transaction `b84fce37cd31ea6463d2c59fa1c2a7cd0871e1620146fe3741308ab2e610b020`. Its input `b2f2086c98b13247f8c5c5216b405d9aab3762ca37737b7dda03983dfc2b3058#0` is attributed to the exact address above and contains `1,000,000,000` atomic units of the canonical Preprod tUSDM unit `e675b46e4d2242c991a8932a99db3044e80515ae14b4c4ccf6b3f4c9 + 0014df10745553444d`.
- The same transaction consumes that tUSDM UTxO as an input to the B1 Pool funding/materialization path. This makes the address the historically evidenced wallet source used for the tUSDM amount in question; it is not inferred from a ticker, balance-only holder scan or an unrelated script address.
- The independent `preprod-oracle-state-deployment.json` record identifies the same address as the Preprod wallet associated with Oracle State UTxO `fab6b85906cb804830954f50882623ef8a963d18330dedcd33fb23f3a1902a7a#0`, providing a second, separate repository/ledger correlation.

The records are historical and their own authority qualifiers remain in force. They corroborate the address requested by the owner; they do not prove legal identity or replace the two required proof-of-possession signatures.

#### C. Updated enrollment status

- Intended Preprod Shelley address: **RESOLVED / OWNER-IDENTIFIED**.
- GitHub personal-key signature over the exact ORBS: **NOT YET SUPPLIED**.
- CIP-8 `COSE_Sign1` signature from this address over the same ORBS: **NOT YET SUPPLIED**.
- `R_O`: **NOT ESTABLISHED** until both signatures and lifecycle checks verify.
- OAR/Genesis Release authority: **NOT ISSUABLE YET**.

The prior incorrect address is not reused. This entry authorizes no transaction, wallet signing, key generation, deployment, policy update or Mainnet use. The next safe step is to present the exact ORBS challenge to the owner for review and proof-of-possession signing; any signature must be over the exact bytes and digest, not a retyped or modified variant.


### 10.56 — Canonical ORBS v1 challenge materialized in PR (2027-01-02)

**Classification:** CHALLENGE PUBLISHED / BOTH OWNER PROOFS PENDING / NO ROOT ENROLLMENT. This section records the exact canonical message file created after the owner selected the historically evidenced wallet address in §10.55. It supersedes the earlier draft nonce/challenge file supplied before this materialization. Only the exact bytes below are eligible for signatures.

- Canonical repository path: `docs/COORDINATION/OWNER-ROOT/ORBS-PREPROD-v1.txt`
- Record ID: `immortal-orbs-preprod-a16653c13a6142b9`
- Network/scope: `cardano-preprod` / `OWNER_AUTHORIZED_PREPROD_GENESIS`
- Wallet address: the exact §10.55 resolved Preprod Shelley address.
- Canonical message length: **442 bytes**, UTF-8, no BOM, LF line endings and exactly one final LF.
- SHA-256 of the exact 442 canonical message bytes: `64da5d205b238faabbfe55373dc038ca53f1040f305f17331cf143a76d7b02a0`.
- CIP-30 `signData` payload: hex encoding of those same 442 bytes, supplied in the companion owner-facing envelope artifact; do not sign the surrounding envelope or a retyped version.
- Creation commit: `32a9d989904d0bbece62aafd5c04e344524a315f`; the GitHub commit API reports `verification.verified=false`, `reason=unsigned`. It is only publication of the challenge file and is **not** accepted as the owner's GitHub proof.

The random 256-bit nonce is unique to this challenge. Any change to the message, address, record ID or nonce invalidates both proof artifacts and requires a newly generated challenge. The nonce is public challenge material, not a credential or secret.

#### Required owner actions / acceptance tests

1. **Cardano proof:** use the nominated address to produce a CIP-8 `COSE_Sign1` via the wallet's CIP-30 `signData` operation over the exact message bytes. The returned key/signature object must verify cryptographically, and the protected address/public-key binding must match the nominated Preprod address. A transaction signature or transaction submission does not satisfy this requirement.
2. **GitHub proof:** create a commit signed by the owner's personal GPG or SSH key registered to the repository-owner account. The signed commit's tree must contain the exact file at the path above; GitHub must report the commit signature as verified and map its signing key to the expected owner account. The unsigned publication commit above is not sufficient. A later owner-signed commit may retain the file unchanged in its tree and include a proof receipt or attestation referencing the exact digest.
3. **Cross-channel equality:** verify both signatures against the same SHA-256 digest and exact ORBS bytes. Reject two artifacts that merely mention the same address but sign different bytes.
4. **Lifecycle checks:** check signing-key status, wallet-key control, challenge freshness/one-time use and the owner-root relying policy. A historical GitHub Verified state alone is not a permanent revocation check.
5. **No side effects:** no UTxO spend, transaction, mint, deployment, OAR issuance or Genesis Release authority is created by these signatures.

Until both signatures have been supplied and independently verified, `R_O` remains **DRAFT / UNVERIFIABLE**. A successful CIP-8 signature alone does not establish the GitHub owner binding; a successful GitHub signature alone does not establish control of the Cardano address. No source, ABI, V3, workflow, ledger or wallet state was changed in publishing this challenge.
