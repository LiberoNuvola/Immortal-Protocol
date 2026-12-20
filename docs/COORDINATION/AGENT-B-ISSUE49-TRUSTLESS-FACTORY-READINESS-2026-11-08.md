# Agent B — Issue #49 trustless Factory readiness and governance/target dependency audit

**Date:** 2026-11-08  
**Branch:** `work/immortal-green-closure`  
**Exact reviewed HEAD:** `0cc3e4f077e5f6544dfeff2894f42b805121f49c`  
**Classification:** DESIGN / READINESS AUDIT — NON-NORMATIVE; NO IMPLEMENTATION AUTHORITY  
**Scope:** Issue #49, Registry identity issuance, permissionless OpenRound, governance/configuration trust root, and exact BeaconTarget derivation.

## 1. Executive disposition

The authenticated per-round Registry design has a viable **identity-and-uniqueness mechanism candidate**: one Factory state-thread token (STT) per PRE-RICH game/deployment namespace, with one deterministic round identity token minted when the Factory advances. Separate Registry UTxOs remain live per round. Any eligible subject can submit the valid transition; the Factory state serializes competing submissions.

That mechanism is not, by itself, a trustless round-opening authority. It proves that one Factory instance opened one Registry for a given sequence position and that consumers can distinguish its authentic identity token from fake Registry-shaped outputs. It does **not** prove that the selected target was the canonical target, nor that the application configuration authorizing it was genuinely adopted.

The protocol-owner clarifications in Issue #49 make the missing dependencies explicit and non-negotiable:

1. No per-round signature or runtime allowlist from a RoundDefinitionAuthority, B1 publisher, relayer, keeper, maintainer, administrator, or off-chain service.
2. OpenRound must be a deterministic on-chain transition from authenticated, adopted application configuration and authenticated target inputs. Anyone may submit/retry it.
3. The existing governance Haskell replay is not a Cardano-verifiable governance state. PRE voting snapshot authenticity and denominator completeness are still unproven.
4. The rule mapping an application round to the full `BeaconTarget`, especially `mainchainRef`, has not been defined as a deterministic, authenticated on-chain predicate.
5. B1 publisher authorization remains a separate external-data trust assumption. It must not become round-opening authority or be described as publisher-independent truth.

**Conclusion:** retain the Factory STT as the preferred candidate for per-round identity uniqueness, but mark Issue #49 **NOT IMPLEMENTATION-READY / NOT DEPLOYABLE AS TRUSTLESS** until the governance-to-Cardano state and deterministic target-derivation dependencies are designed and independently reviewed. Do not replace those dependencies with a signer, committee, server, or manually approved permit.

This audit does not change the first-Issue gates in Issue #37, Issue #43 release-blocking status, 500×, V3 carrier semantics, Reveal semantics, or any deployed state.

## 2. Exact source baseline and verified facts

The active branch resolves to `0cc3e4f077e5f6544dfeff2894f42b805121f49c`. The source blobs inspected at that HEAD include:

| Path | Blob SHA | Relevant current behavior |
|---|---|---|
| `plutus/BeaconRegistry.hs` | `184f4178139dde01845853dcc0ab51371949ec9b` | Pending → Ready only; nominated datum relayer signs; no Registry identity token check; no full Value equality check |
| `plutus/MintPolicy.hs` | `0d59fc05b4c11873984fffd10014bd46d8470509` | `readRegistry` scans reference inputs by payment ScriptHash and returns the first matching datum |
| `plutus/PrizeValidator.hs` | `0e76d5c3bfd636b2cf212b3513ca84d48c6e3a41` | `readRegistry` has the same first-match pattern |
| `plutus/Types.hs` | `60caeb747018b512e8e6ae7d8a100bb7023863d9` | Seven-field `BeaconRegistryDatum`; no Factory/round identity field |
| `src/createRound.ts` | `4112d87b7b6d88d77da0bbaee5ed2e172527609e` | Caller supplies `BeaconTarget` and `relayerPkh`; builder uses ordinary `payToContract`; no on-chain authenticated initialization |
| `src/registryFlow.ts` | `c402d52ed1e60bb63d0f47d80de6cf0d48c71691` | `GameRoundCommitment` consistency is checked off-chain; comments explicitly state the seven-field on-chain datum does not authenticate it |
| `src/beacon.ts` | `4ad58dedb68bb3db1b52900b113126105dcd8766` | Full `BeaconTarget` tuple is networkId, round, mainchainRef, version |
| `IMMORTAL/governance/Governance.hs` | `982b8fc6e1cc7a703ddb3a9f01487d5cecba317d` | Snapshot is a Haskell list of EntityId/Weight pairs; `snapshotValid` checks timestamp, positive weights and unique EntityIds, not ledger balance provenance or completeness |
| `IMMORTAL/governance/GovernanceAuthorization.hs` | `8a2716ed368e7403fbac82c7121369bc95ae53d1` | `authorizationValid` is an event-type/actor-class mapping; `evidenceValid` checks non-empty evidence-reference strings |
| `IMMORTAL/governance/GovernanceEventSchema.hs` | `3f933e727b4316e44bc2f456470410b3a8c635bc` | Canonical event model is chain-neutral data; no Cardano credential witness or ledger transaction context in the event itself |
| `plutus/export/Export.hs` | `b33cd08b2d9dc6800215e771f18d561c87bc34c7` | Exports BeaconRegistry, B1, MintPolicy, PrizeValidator, Genesis and V3 scripts; no governance validator or governance-state carrier |

Additional source observations:

- `src/createRound.ts` expressly documents that anyone can currently create competing Pending outputs with different relayer hashes.
- `src/registryFlow.ts` computes and checks `GameRoundCommitment` client-side; this does not make the commitment ledger-authenticated.
- The off-chain `src/mint.ts` selector rejects multiple matching Pending entries, but that is client behavior, not a ledger trust boundary.
- The existing Genesis one-shot carrier mint policy is a useful structural precedent for consuming a concrete seed reference once. It does not prove the correctness of arbitrary initial configuration data unless the genesis commitment is itself fixed and checked.

The current code therefore matches the security gap in Issue #43: a payment-ScriptHash match or a Ready-shaped datum is not an authenticated per-round Registry identity.

## 3. Threat model and invariants

The design must reject:

- Fake Pending or Ready datums at the Registry script address.
- A valid-looking datum with no authentic round identity asset.
- A round token minted under a different Factory namespace.
- Duplicate, missing, substituted, burned, or wrong-quantity identity assets.
- Multiple matching Registry reference inputs, regardless of list order.
- A Registry datum whose numeric round and embedded target round differ.
- A target whose network, round, mainchain reference, or version differs from the canonical target.
- An OpenRound transaction that changes the target, config, publisher, or progression rule.
- A second issuance of the same round identity, including after retries, competing keepers, or transaction replay.
- A Pending creator selecting its own publisher key.
- RegistryPublish that substitutes the publisher, removes/replaces the identity token, reduces/inflates/substitutes the Registry Value, or creates multiple continuations.
- Any transition requiring a privileged per-round signature or an allowlisted submitter.

Permissionless execution means any eligible participant/runtime may construct, submit, and retry a valid transaction. It does not mean that a caller may choose unverified target data. A Factory must validate the protocol predicate and authenticated inputs itself.

## 4. Alternatives

### A. Independent per-round permit UTxOs

**Rejected as a root uniqueness mechanism.**

A deterministic asset name and a publisher signature do not stop a stateless minting policy from authorizing that same target/name in separate transactions. Giving each permit a separate one-shot seed creates separate policy IDs, so two permits for the same logical round can appear under different namespaces unless there is already an authenticated canonical registry/allowlist. If permits are issued by one shared singleton authority, that authority is functionally a Factory and the extra permit stage adds cost without removing the root serialization mechanism.

A permit may be used as a bearer representation of a Factory-approved transition, but it must not replace the Factory's authenticated unique state.

### B. One Factory STT per game/deployment namespace

**Preferred candidate for uniqueness and replay prevention; not sufficient for trustless target authorization.**

The Factory is one authenticated state UTxO whose thread token is unique. Each successful OpenRound transition consumes that state, advances the sequence, mints one per-round identity token, and creates one Pending Registry output. Previously created Registry UTxOs remain separate and may coexist.

The Factory predecessor serializes competing OpenRound transactions: only one transaction can consume that predecessor. A stale competitor must re-read the new Factory state and rebuild. No submitter key or keeper allowlist is required.

The candidate invariants are:

- Exactly one Factory state token exists in exactly one continuing Factory UTxO.
- The Factory token is never duplicated or burned.
- Only the Factory transition can mint a round identity.
- One round identity token has quantity exactly one and is carried by exactly one Registry UTxO.
- The Factory records the last successfully opened round (or equivalent monotonic state); the mint policy rejects a second issuance for the same sequence position.
- The OpenRound transaction creates exactly one Registry output at the configured Registry address, with the exact Pending datum and exact round token.
- RegistryPublish preserves the identity asset and the complete Registry Value unchanged, preserves the full target and publisher identity, and creates exactly one continuing Registry output.
- All trusted consumers require the exact Factory policy ID, the expected round token name, quantity exactly one, the configured Registry address, and exactly one matching reference input.

A domain-separated token name may be derived from the numeric round; the Factory policy ID supplies the game/deployment namespace. This matches the current off-chain selection model, which is primarily round-number based. The full `BeaconTarget` must still be compared field-for-field. A numeric round token is not a substitute for target authentication.

## 5. Candidate script-hash topology — avoid a Factory/Registry cycle

A direct design in which the Factory is parameterized by the Registry hash while the Registry is also parameterized by the Factory policy ID creates a circular script-hash dependency. Do not build that topology.

A candidate acyclic dependency order is:

1. Compile the BeaconRegistry validator as an independent script whose hash does not depend on the Factory policy ID. Call this hash `H_R`.
2. Compile the Factory STT multi-purpose script parameterized by `H_R` and the immutable deployment/bootstrap parameters. Its own script hash is also the Factory token currency symbol `H_F`.
3. Derive the round token name from a fixed domain separator and the numeric round. The asset is `(H_F, roundTokenName(round))`.
4. Parameterize MintPolicy and PrizeValidator with the exact Registry credential/address `H_R` and the expected Factory policy ID `H_F`. Apply the same expected identity rule to Aiken V3 SyncBeacon.
5. Keep RegistryDatum at its existing seven-field ABI for the first design candidate. The Factory sets `brRelayerPkh` from the authenticated application configuration when it creates Pending. RegistryPublish preserves that field and the identity asset. The Registry validator can inspect the identity token in its own input and preserve it without taking `H_F` as a parameter; the authoritative `H_F` check remains in the configured ticket consumers.

This is a dependency proposal, not a proven compiler/script construction. The exact STT purpose handling, token parsing, value constraints, script hashes, CEK cost, and transaction-size impact must be established with a small isolated prototype and exact pinned toolchain before implementation. Do not assume that conceptual hash acyclicity proves the actual Plutus artifact graph is valid.

## 6. Trustless OpenRound architecture

The Factory must not accept a target merely because it is supplied by a caller, a B1 publisher, a relayer, a keeper, an API, or an off-chain Haskell replay.

The intended architecture is:

```text
immutable genesis anchor
        |
        v
ledger-verifiable adopted application configuration
        |
        +---- authenticated target inputs / deterministic target resolver
        |
        v
Factory state + deterministic next-round predicate
        |
        v
any eligible submitter may relay OpenRound
        |
        v
Factory validates on-chain and atomically:
  - advances Factory state
  - mints one round identity
  - creates exactly one Pending Registry
```

### 6.1 Immutable genesis anchor

A one-shot seed reference may establish the initial Factory STT. It is a finite bootstrap anchor, not an ongoing administrator capability.

The deployment manifest must fix and independently reproduce the initial commitment: Factory instance/game namespace, initial ruleset/config commitment, Registry credential, B1-only trust profile, publisher identity, progression rule, target-derivation contract, script hashes, seed reference, and the expected initial Factory state. The bootstrap path must constrain the exact initial Factory output and token placement; consuming a seed once is not enough if the first submitter can choose arbitrary initial configuration.

After bootstrap, the seed grants no pause, target selection, arbitrary mint, publisher override, upgrade, or recovery power. Any later config change must pass the canonical governance transition.

### 6.2 Governance-to-ledger prerequisite

The existing Haskell governance model is not yet a Cardano-verifiable authority:

- `EntityId` is an integer and a `Snapshot` contains supplied `(EntityId, Weight)` pairs.
- `snapshotValid` checks structural properties but does not prove that weights equal PRE balances at the voting-start snapshot or that the denominator includes every eligible entity.
- `GovernanceAuthorization.authorizationValid` maps actor classes to event types; it does not authenticate a real Cardano credential or transaction signature.
- `evidenceValid` checks that evidence-reference strings are non-empty; it does not verify the referenced evidence on-chain.
- Canonical replay is deterministic over supplied events, but determinism is not proof of event provenance.
- The Plutus package includes Governance Haskell modules and tests, but the exported script set contains no governance validator/state carrier.

A trustless Factory therefore requires, before it can consume an adopted configuration:

1. A Cardano-verifiable governance/genesis anchor for the constitution and initial ruleset.
2. Credential-bound proposal, vote, delegation, review, adoption, conformance, and canonicalization records.
3. A voting-start PRE snapshot proof that establishes both authenticity and denominator completeness, without silently changing the normative non-custodial linear-PRE voting representation.
4. An on-chain verifier for the frozen GOV-16/17/18 quorum, approval, delegation, timing, challenge/finality, adoption, conformance, and canonicalization lifecycle.
5. An authenticated application-config state that advances only from a verified canonical governance transition and exposes the currently adopted application namespace, ruleset/config hash, progression/skip policy, target-derivation contract, and B1 trust profile.

No off-chain indexer, signed JSON, bare Merkle root, Haskell replay result, evidence URL, or single publisher/committee signature may substitute for snapshot completeness or governance verification. A lock/escrow voting representation would materially alter the current non-custodial voting contract and is not selected here.

### 6.3 Deterministic BeaconTarget derivation prerequisite

`BeaconTarget` is the complete tuple:

`(networkId, round, mainchainRef, version)`.

The application configuration and authenticated inputs must determine this tuple before Registry creation. In particular, the rule that determines `mainchainRef` must be specified and independently verifiable. Do not invent a block schedule, selector, round-to-mainchain mapping, time threshold, or external proof source in this task.

The B1 publisher may publish its authorized observation for an already-determined target. It must not choose or rewrite the target. If the required target input is unavailable or its proof does not validate, OpenRound fails closed.

B1 remains an authorized-publisher external-data profile; Factory identity does not prove Materios finality or publisher-independent external truth. B3/B4 proof paths remain separate and are not a fallback silently added to this B1 Factory.

## 7. Publisher binding

The B1 publisher is a property of the adopted Factory/application configuration, not a property selected by the creator of Pending.

At OpenRound, Factory must copy the currently authenticated B1 publisher identity into the seven-field Registry datum. Because the Registry identity token can only be minted by Factory, and RegistryPublish must preserve both the token and `brRelayerPkh`, the Pending creator cannot substitute a publisher.

RegistryPublish remains a separate B1-authorized publication action. It requires the publisher signature and validates the Beacon derivation from the supplied `mcHash` and Materios context, while preserving the target, round, publisher and full Value. This is intentionally not a claim that B1 observations are trustless.

A publisher/configuration change, if allowed, must be a versioned canonical governance/configuration transition. It must affect only rounds opened under the new configuration and must not rewrite the publisher already fixed in existing Registry datums.

## 8. Canonical Registry read contract

Every ledger consumer must implement the same fail-closed rule:

1. Match the exact configured Registry payment credential/address (including the required staking-credential form).
2. Match the exact Factory currency symbol `H_F` and domain-separated token name for the target round.
3. Require the identity asset quantity to be exactly one.
4. Require exactly one matching reference input. Reject zero, multiple, substituted, or lookalike matches; never use first-match order.
5. Decode inline datum or datum-hash witness fail-closed. Reject missing, malformed, or undecodable datums.
6. Require `brRound == btRound(brTarget)`.
7. Compare networkId, numeric round, mainchainRef, and version exactly against the ticket target.
8. Require the lifecycle state expected by the consuming action (Pending for Issue; Ready for SyncBeacon).
9. Reject any Registry output/reference that lacks the authenticated identity, regardless of how plausible its datum appears.

Apply the same asset/address/target/uniqueness semantics to:

- `plutus/MintPolicy.hs::readRegistry`;
- `plutus/PrizeValidator.hs::readRegistry`;
- `poc/aiken-reveal-parity/lib/immortal/sync_beacon_transaction.ak::read_registry`;
- off-chain `src/mint.ts`, `src/gameFlow.ts`, `src/registryFlow.ts`, and `relayer/beaconRegistrySelection.js` selectors (as convenience checks, never as the trust boundary).

## 9. RegistryPublish transition contract

For an authenticated Registry input:

- exactly one Registry script input at the exact Registry address;
- exactly one continuing Registry output at the same exact address;
- the authenticated per-round identity asset quantity is one in both input and output;
- no mint or burn of the identity asset during publication;
- complete Registry Value is identical before and after;
- target is unchanged field-for-field;
- `brRound == btRound(brTarget)` in both states;
- Pending → Ready only;
- Beacon value equals the canonical derivation from target, mcHash and Materios context;
- mcHash/context remain non-empty and unchanged where required by the current contract;
- publisher identity is unchanged and the configured B1 publisher is the signer;
- no additional continuation or Registry-script input is accepted.

The exact datum/redeemer ABI should remain unchanged for this first candidate. The identity is carried in Value. If the implementation cannot prove the publisher's initial binding from the Factory-created identity token while retaining the seven-field datum, stop and submit a separate ABI decision instead of silently adding fields.

## 10. Progression, concurrency and retries

Use one Factory namespace per PRE-RICH game/deployment for this ABI generation. This avoids ambiguity where different games share the same numeric round while existing consumers group primarily by round.

A strict monotonic sequence is required. The proposed baseline is to open only the next round number represented by the authenticated Factory/config state. A skip, if the protocol permits one, must be a deterministic rule-driven transition visible in canonical state; no operator may manually skip, reopen, freeze, or reorder. The exact progression and skip predicates remain application-policy decisions and must be fixed in the adopted configuration before code.

Concurrency behavior:

- Two keepers racing on the same Factory predecessor cannot both advance it.
- The winner creates the one identity/Registry pair.
- The losing/stale transaction fails because its Factory input is spent.
- Any eligible participant may re-read and retry from the new Factory state.
- Already opened Registry UTxOs remain independent, so publishing one round does not consume another round's Registry state.
- Round identities remain non-fungible and cannot be reissued after resolution; no burn/reissue path is allowed.

## 11. Legacy compatibility and migration

Existing seven-field Pending/Ready Registry UTxOs without the new authenticated identity must not be treated as authenticated by the new consumers. They fail closed under the new read contract.

Before activating the new consumer hashes, inventory any live tickets/Registry UTxOs that depend on the legacy path. An already-issued, not-yet-synced ticket may be stranded if its legacy Registry ceases to be accepted. Do not assume that a Registry-only migration is safe for a live ticket. Either retain a separately qualified legacy path until all affected tickets resolve, or design and separately authorize an explicit migration that authenticates the exact old target and cannot create a duplicate round identity. No automatic migration is approved by this audit.

For a fresh deployment namespace with no live legacy tickets, legacy Registry outputs can simply remain unsupported by the new namespace. Do not reuse an old round number in a way that lets a legacy output collide with the new identity.

## 12. Implementation and resource gates

Issue #49's existing implementation-path comment records a mandatory size gate: the reviewed Haskell V2 PrizeValidator was measured at **16,443 bytes**, and a reference-script publication transaction at **16,540 bytes**, against the **16,384-byte** transaction limit. These measurements require a fresh same-source/same-toolchain reproduction before they are treated as current, but they already make adding identity lookup logic to the PrizeValidator an unsafe assumption.

Before any consumer implementation:

1. Rebuild and capture the exact current exported factory/parameterized validator bytes with pinned compiler/toolchain.
2. Link the factory source, parameterization inputs, output CBOR, script hash and deployed artifact by reproducible evidence.
3. Measure a no-semantic-change candidate and transaction envelope before adding the Registry identity predicate.
4. Establish Haskell V2 CEK and transaction-size impact, not only source-code size.
5. Do not use a smaller Aiken V3 path as a shortcut or claim cross-language parity from harness completion.
6. Preserve V3 carrier semantics, Reveal semantics/economics, 500×, KA/KC/KD, EEV/USDM authority and the existing datum/redeemer ABI.

The adversarial conformance matrix must include at least:

- Bootstrap wrong seed, seed replay, wrong initial config, wrong output address, missing/duplicated Factory token, counterfeit Factory, and value/datum substitution.
- OpenRound without a privileged signature; altered/unverified target; wrong network/round/mainchainRef/version; stale config; out-of-order/repeated opening; duplicate mint; unauthorized token name; burn; extra Registry output; wrong Registry address; concurrent predecessor race and permissionless retry.
- Fake Ready without identity; arbitrary fake token; wrong Factory policy ID; token quantity 0/2; missing/duplicated/substituted token; wrong address/staking credential; multiple matching refs in both orders; malformed datum; missing datum witness; wrong lifecycle; complete target mismatch.
- RegistryPublish wrong/non-publisher signature; publisher substitution; duplicate input/continuation; target or round substitution; missing/changed token; reduced/inflated/substituted Value; wrong Beacon derivation.
- Equivalent acceptance/rejection results for MintPolicy, Haskell V2 PrizeValidator and Aiken V3 SyncBeacon, with harness completion separated from property PASS/FAIL and raw outcomes retained.

## 13. Exact implementation prerequisites

Issue #49 may proceed to implementation planning only after these prerequisites are independently closed:

| Gate | Required evidence | Current disposition |
|---|---|---|
| G1 — Governance/genesis trust root | Authenticated initial config; verifiable canonical governance state; PRE voting snapshot authenticity and denominator completeness; credential-bound event lifecycle | **BLOCKED** |
| G2 — Target derivation | Deterministic, authenticated rule for complete BeaconTarget, including mainchainRef; no caller/publisher target selection | **BLOCKED** |
| G3 — Factory identity | STT design, uniqueness/replay proof, exact output constraints, hash-acyclic topology, bootstrap reproducibility | **DESIGN CANDIDATE** |
| G4 — Registry lifecycle | Authenticated initialization, immutable publisher binding, exact Value continuity, canonical read contract | **DESIGN CONTRACT; NOT IMPLEMENTED** |
| G5 — Resource feasibility | Fresh factory-to-artifact provenance, Haskell V2 bytes, CEK cost, transaction size | **BLOCKED / MUST REPRODUCE** |
| G6 — Legacy safety | Inventory live tickets/registries; decide old-path retirement or explicit migration | **BLOCKED** |
| G7 — Owner approval | Reviewed trust root, target rule, progression, bootstrap and exact changed-path authorization | **NOT GRANTED BY THIS DOCUMENT** |

Implementation remains a separate write slot with exact starting HEAD and a bounded changed-path manifest. This document does not authorize code, datum/redeemer changes, workflow edits, CI dispatch, wallet signing, transactions, deployment, or Preprod/Mainnet queries.

## 14. Next Agent B work

The next useful work is not to add a per-round signer or start coding the Factory. It is to close the two missing inputs at design level:

1. **Governance-to-Cardano canonical state:** design how the existing GOV-16/17/18 rules obtain an authentic and complete PRE snapshot and become a ledger-verifiable adopted application-config state without changing the frozen voting representation or delegating authority to a snapshot publisher.
2. **BeaconTarget derivation:** identify the exact canonical source and proof contract that determines networkId, round, mainchainRef and version before B1 publication. Keep B1 observation and B3/B4 canonicality trust domains separate.

Until both are closed, the Factory can be specified as a uniqueness state machine, but no honest trustless OpenRound implementation can be declared ready.

## 15. Explicit non-effects

- No production code, ABI, validator, minting policy, script parameter, workflow, branch topology, test, CI run, wallet action, transaction, deployment, or ledger state was changed or executed.
- No new authority, signer, threshold, schedule, skip rule, proof provider, target formula, or economic parameter was selected.
- No V3 or Reveal semantics were changed.
- Issue #43 remains release-blocking.
- Issue #37 first-ticket admission/EEV/R1/Kc gates remain independent and unresolved by this work.
- B1 remains an authorized-publisher external-data profile, not a fully publisher-independent trust model.


## 2026-12-20 addendum — SyncBeacon Yaci result and Registry source re-audit

**Reviewed branch HEAD:** `da9dbb94b63919dcf4f6192142e1a2281e49ab2d`  
**Exact Aiken candidate source tested:** `4d4a89623894d4742ab48375e00b5066783a245d`  
**Native local-ledger run:** [Cardano Integration Lab #2958](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525096)  
**Aiken unit/context run:** [Aiken B1 PrizePool Claim Slice #76](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50637525107)

The exact-source Aiken build/test completed with **254 checks, 0 errors, 4 warnings**. The subsequent 14-case SyncBeacon characterization on the local Yaci ledger completed successfully as a harness. Its evidence ID is `e76d8105c94302e5b17e42a7b609feb23674addd11ac657ad62f568d106272f3`.

| Property | Result | Interpretation |
|---|---:|---|
| `multipleRegistryReferencesAccepted` | `false` | Exact-singleton source guard is now confirmed on local Yaci |
| `invalidRegistryReferenceAccepted` | `false` | Invalid reference rejected |
| `duplicateStructureAccepted` | `false` | Duplicate structure rejected |
| `immutableMutationAccepted` | `false` | Immutable Prize identity mutation rejected |
| `valueMutationAccepted` | `false` | Continuing Prize value mutation rejected |
| `fakeReadyAccepted` | `true` | **Unauthenticated Ready-shaped Registry reference remains accepted** |

The run correctly emitted `UNAUTHENTICATED_READY_REFERENCE_ACCEPTED_BY_AIKEN_SYNCBEACON` and `deploymentGateClosed=true`. This is local ephemeral Yaci evidence only; it does not qualify Preprod/Mainnet or authenticate the B1 external observation.

### Canonical Haskell V2 path remains independently open

A re-read of the active branch source confirms that `plutus/PrizeValidator.hs::readRegistry` and `plutus/MintPolicy.hs::readRegistry` still return the first reference input matching the Registry payment ScriptHash. Neither reader checks an authenticated Factory round identity asset or enforces exact singleton cardinality. The Aiken V3 exact-singleton hardening therefore remains a source-level differential; do not describe it as Haskell/Aiken parity.

The same source review confirms that `plutus/Types.hs` still defines the seven-field `BeaconRegistryDatum`, without a Factory/round identity commitment. `src/createRound.ts` still accepts caller-supplied `BeaconTarget` and `relayerPkh` and creates Pending via ordinary `payToContract`. The Factory STT remains a design candidate; no Factory implementation appears in the active source tree.

The existing `BeaconRegistry.hs` CEK characterization also documents two independent transition gaps: `RegistryPublish` accepts `brRound /= btRound(brTarget)` and accepts a continuing-output Value delta. The current validator does check the nominated relayer signature, non-empty context/hash, and one Registry input/continuing output, but those checks do not authenticate how the Pending datum, target, or relayer were selected. These gaps must be handled within a separately approved Registry lifecycle change; this addendum does not modify the canonical V2 validator or ABI.

### Updated disposition

- **Aiken V3 reference cardinality:** source and local-Yaci property PASS.
- **Aiken V3 fake-Ready provenance:** confirmed FAIL / P0; deployment gate closed.
- **Haskell V2 and MintPolicy Registry lookup:** first-match behavior remains open.
- **Registry initialization / publisher binding / Factory identity:** design only, not implemented.
- **G1 governance-to-ledger state and G2 deterministic complete BeaconTarget derivation:** still BLOCKED.
- **Haskell V2 resource feasibility and legacy live-ticket migration:** still BLOCKED / must be separately evidenced.

No Factory STT, Registry identity NFT, new authority, new datum/redeemer field, script parameter, validator behavior, deployment, or governance rule is selected or implemented by this addendum. Existing V3 carrier, Reveal semantics, economics, 500×, and `main` are unchanged.


## 2026-12-20 design correction — Factory STT purpose/language constraint

A focused ledger-language review exposes a required constraint missing from the original candidate topology in §5.

The proposed acyclic arrangement relies on the Factory identity script having the **same script hash** as both:
- the Factory script address payment credential; and
- the Factory STT / per-round token currency symbol.

That is a valid architectural shape only when the language-level script interface supports the same compiled script across Spending and Minting purposes.

The Plutus ledger-language contract distinguishes the argument arities:

- Plutus V2 Spending receives `datum, redeemer, ScriptContext` (three arguments).
- Plutus V2 Minting receives `redeemer, ScriptContext` (two arguments).
- The official Plinth guide explicitly says the same V1/V2 script cannot be used for Spending and a different purpose because the spending script has one additional argument.
- Plutus V3 scripts receive a single `ScriptContext` argument for every purpose; the official guide explicitly identifies this as allowing one script to be used for Spending and other purposes.
- Aiken validator blocks can define both `mint` and `spend` handlers in one validator; the generated script has one hash shared by those handlers.

References:
- Plinth, “Plutus Ledger Language Version”: https://plutus.cardano.intersectmbo.org/docs/working-with-scripts/ledger-language-version
- Aiken, “Validators”: https://aiken-lang.org/language-tour/validators

### Required correction to the candidate

1. The same-hash Factory STT + Factory spending-validator topology must be a **Plutus V3 multi-purpose script**, for example a separately built Aiken V3 Factory with explicit `mint` and `spend` handlers. Do not implement that topology as one Haskell Plutus V2 script.
2. The existing `poc/aiken-reveal-parity/aiken.toml` does declare `plutus = "v3"`, but its project description explicitly says it is an isolated Reveal parity harness and **not a deployable validator**. It is not an existing Factory implementation and must not be repurposed silently.
3. The proposed Factory V3 would be a **new independent contract**. This does not authorize changing the current V3 carrier, Aiken Prize/Pool candidate, Reveal logic, or canonical Haskell V2 validators.
4. Haskell V2 consumers may remain separate consumers that validate the exact Factory currency symbol/token name in reference inputs, but their compiled-size and CEK costs must be reproduced. The existing 16,443-byte Haskell Prize validator measurement makes this a mandatory feasibility gate, not a presumed small patch.
5. The isolated prototype must prove, from exact compiler artifacts, that the minting and spending handlers have one identical Plutus V3 script hash; that the bootstrap mint is seed-bound and emits exactly one Factory state token at the matching script address; and that every OpenRound mint advances the authenticated Factory state and creates one matching per-round identity token plus exactly one Pending Registry output.
6. Both handlers must reject every other purpose/action by default. The test suite must distinguish handler/property outcomes from mere harness completion.

### Consequence for G3

G3 remains **DESIGN CANDIDATE / NOT IMPLEMENTED**, with this added language gate:

- **G3a — Hash/purpose topology:** Plutus V3 multi-purpose Factory only; exact same hash for spend credential and mint policy must be demonstrated by build output.
- **G3b — Bootstrap and progression:** seed uniqueness, fixed initial configuration commitment, one Factory state token, one deterministic next-round identity, no burn/reissue, and permissionless competing-submitter race.
- **G3c — Consumer binding:** exact Factory policy ID + domain-separated round token name, quantity one, exact Registry address, exactly one reference, and matching datum/target in every consumer.
- **G3d — Resource/parity:** Haskell V2 consumer bytes/CEK, Aiken V3 consumer behavior, transaction envelope and cross-implementation acceptance/rejection matrix.

No code, project configuration, ABI, script, policy ID, governance model, target rule or deployment binding is changed by this correction. G1 governance-to-ledger state and G2 deterministic authenticated BeaconTarget derivation remain BLOCKED; therefore this clarification does not promote Issue #49 to implementation-ready.


## 2026-12-20 addendum — G2 source triangulation: target is currently caller-controlled

**Reviewed branch:** `work/immortal-green-closure`  
**Branch HEAD before this addendum:** `bfdeb9b81d96916d6545e507132281e7c1441f91`

The G2 gap is now concretely traced through the source path; it is not merely an unspecified architecture question.

### Source evidence

| Source | Blob SHA | Observation |
|---|---|---|
| `src/beacon.ts` | `4ad58dedb68bb3db1b52900b113126105dcd8766` | `BeaconTarget` is exactly `(networkId, round, mainchainRef, version)`; encoding only commits to supplied fields and does not establish their provenance |
| `src/mint.ts` | `1cde621e072db3b9db5b699377915b80b7db5c3e` | Mint options accept caller values for `networkId`, `roundId`, `mainchainRef`, `gameVersion`; defaults are network 0, round 0, version `V1`, and `utf8("pre-rich-round-${roundId}")` for `mainchainRef` |
| `src/createRound.ts` | `4112d87b7b6d88d77da0bbaee5ed2e172527609e` | `CreatePendingRoundParams.target` is caller supplied; function validates nonnegative round and relayer-PKH length, then uses ordinary `payToContract` to create Pending |
| `src/registryFlow.ts` | `c402d52ed1e60bb63d0f47d80de6cf0d48c71691` | Off-chain `GameRoundCommitment` checks gameId, roundId, configHash, protocolVersion; comments expressly state the current seven-field datum does not store/authenticate it |
| `plutus/BeaconRegistry.hs` | reviewed on same branch | RegistryPublish derives the Beacon deterministically from the datum's existing target and the supplied Materios hash/context, then preserves target in continuation; this authenticates transition integrity under the relayer, not canonical target origin |
| `PRE-RICH/docs/B3-BEACON-CONFORMANCE-INVESTIGATION.md` | `f1ef092d58eeee6916349944adbc527748800416` | Explicitly classifies external-source authenticity and publisher independence as OPEN for B1 |

### Triangulated disposition

- **Integrity of the supplied target:** present in deterministic encoding/Beacon derivation and target-preservation checks.
- **Authentication of target selection before Pending creation:** absent in the current source path.
- **Canonical derivation of `mainchainRef` from Materios or other authenticated chain state:** no source rule or on-chain proof contract identified in this review.
- **Round-to-mainchain mapping, schedule, selector or time threshold:** not defined; must not be invented by implementation.
- **Off-chain GameRoundCommitment:** useful consistency/hash binding, but presently not stored in the canonical Registry datum and not ledger-authenticated.
- **B1 publisher role:** authenticates the publication action as the designated signer; it must not be repurposed as authority to choose the target.
- **B3/B4:** remain separate stronger proof/trust domains; no silent fallback is authorized.

Thus G2 is **BLOCKED by target-origin/provenance**, not by a missing SHA-256 encoding. The current client defaults are synthetic test/application conventions and cannot serve as Factory authorization. The trustless OpenRound must fail closed until an adopted configuration plus authenticated target input/proof contract deterministically yields the complete tuple.

No source implementation, ABI, validator, target rule, schedule, external proof system, governance rule, or deployment was changed by this audit addendum.


## 2026-12-20 addendum — G2 triangulation across PRE-RICH configuration, governance and Materios

This pass answers the narrower question whether an existing authoritative source already determines the complete `BeaconTarget` / `mainchainRef`.

### 1. Normative PRE-RICH / IMMORTAL boundary

The archived PRE-RICH Constitution (Articles 1–4) sets a clear hierarchy and trust boundary:
- the Constitution is normative; specifications describe implementation; code and tests do not self-promote to authority;
- trustless PRE-RICH may not rely on a human to determine external-state canonicality;
- backend, relayer, database, API endpoint and external provider are not economic authority;
- conditions affecting economic rights must be validator-verifiable and/or bound to authenticated on-chain state;
- B1 is not B3, and PoC-0 is not final canonicality proof.

The IMMORTAL system map likewise separates universal IMMORTAL semantics, PRE-RICH application policy, Cardano Adapter transport and ledger enforcement. This boundary prohibits treating a Materios RPC response or a browser/config value as the target's authoritative origin.

### 2. Existing B3 target specification — useful, but deliberately abstract

`docs/archive/B1-B3_evidence/beacon-canonicality-spec.md` already defines the target architecture:
- before ticket commitments, `CreateRound(roundId)` must establish `roundId, checkpointRef, version`;
- `checkpointRef = f(roundId)` and is immutable for that round;
- the publisher must not choose or change checkpointRef after observing ticket commitments;
- exact `f` remains expressly unspecified and must define domain separation, encoding, protocol version, Materios genesis/network identity, checkpoint/finality rule, timeout and stale-checkpoint behavior;
- a later proof must establish finalized checkpoint and the exact canonical Materios state/key/value.

Thus the protocol's **required property is already specified**, but its production byte-exact function and authenticated source input are not adopted/implemented. This is a B3 design target, not a live B1 rule or deployed proof.

### 3. Materios evidence source — exact state item is known, semantic round binding is not

Research note `docs/research/B3-C-POC2-MATERIOS-ANCHOR-KEY-TRIANGULATION-2026-09-27.md` identifies Materios pallet `orinq-receipts`, storage item `Anchors<T>`, `StorageMap<Blake2_128Concat, H256, AnchorRecord>`. The `submit_anchor` extrinsic accepts caller-supplied `anchor_id`; source does not derive it from PRE-RICH `roundId` or `checkpointRef`.

The Orynq SDK producer convention `anchorId = SHA256(rootHash_bytes || manifestHash_bytes)` is documented as observed SDK behavior only. It is not Materios consensus canonicality or a PRE-RICH-adopted round binding. Native storage proof can authenticate a record at a selected key; it cannot by itself prove that the key is the unique canonical anchor for a PRE-RICH round.

The live B3-B storage proof records likewise establish storage membership at an exact state root, but the cited evidence expressly does not close independent GRANDPA finality or semantic checkpoint-to-round binding. The public RPC GRANDPA-proof methods were previously observed unavailable. Keep these as separate evidence predicates.

### 4. Current operational config / source path

- `src/config.ts` holds browser/deployment environment values (Preprod network, script/address/token identifiers, relayer/oracle endpoints and keys). It has no authenticated on-chain governance configuration object that resolves `roundId -> checkpointRef/mainchainRef`.
- `src/mint.ts` exposes `networkId, roundId, mainchainRef, gameVersion` as caller-level options and uses a synthetic default `pre-rich-round-${roundId}` when `mainchainRef` is omitted.
- `src/createRound.ts` accepts the complete target from its caller and creates Pending with ordinary `payToContract`.
- `relayer/beaconProvider.js` queries a configurable `MATERIOS_API_URL?round=` and accepts `mcHash/materiosContext` from its response. The relayer and RegistryPublish path explicitly describe the current B1 authorized-publisher assumption; the validator deterministically recomputes Beacon from supplied target and observation but does not authenticate the target's origin.
- Off-chain `GameRoundCommitment` is a consistency commitment; source comments state the canonical seven-field Registry datum does not store/authenticate it.

### Triangulated conclusion

**No existing production-authoritative mapping was found that deterministically derives the full target or `mainchainRef` from adopted governance state plus authenticated Materios state.**

What exists:
1. Normative constitutional trust boundaries (no off-chain authority for economic truth).
2. A B3 specification requiring immutable `checkpointRef=f(roundId)`, with exact function explicitly still TBD.
3. A Materios storage schema and storage-proof work that authenticates a chosen `anchor_id` record, while semantic round-to-anchor binding remains open.
4. Operational caller-supplied target/default and B1 publisher observation flows.

What is **not** selected by this audit: round-to-anchor mapping, checkpoint cadence/selection, deadline or stale policy, the source of adopted app configuration, a specific governance event-to-UTxO bridge, the exact `mainchainRef` byte encoding, or a fallback to B1/B3. Those require a normative/adopted protocol decision and then ledger-verifiable enforcement. Do not invent a schedule, use SDK hash convention as canon, or treat RPC/indexer/provider responses as authority.

No source, ABI, target rule, governance rule, proof system, Factory implementation, deployment, V3 carrier, Reveal, economics, 500×, or `main` change is included.


## 2026-12-20 addendum — G1 governance replay vs Cardano-verifiable authority

### Existing governance machinery confirmed

The current standalone IMMORTAL Governance code has real, useful deterministic machinery:
- canonical event envelope and semantic payload in `GovernanceEventSchema.hs`;
- canonical replay and dedicated finalization → adoption → conformance → canonicalization handlers in `GovernanceCanonicalReplay.hs`;
- SHA-256 commitment over canonical UTF-8 preimage in `GovernanceCommitment.hs`;
- event actor-class admission and ruleset compatibility predicates in `GovernanceAuthorization.hs`;
- immutable append-only ruleset model in `RulesetRegistry.hs`.

This confirms the prior gap is not “there is no governance replay/hash code.” The gap is the trust and execution boundary.

### Source-level authority gap

The current event schema has actor class but no Cardano credential/transaction witness; the authorization function maps event type to actor class only. Evidence refs are required and checked for non-empty text, not resolved/authenticated. Ruleset registry and canonicalization are Haskell in-memory state/replay projections, not a Cardano datum/state proof consumed by Factory.

The canonicalization witness describes target artifact/version transition and decision/conformance refs, but does not itself bind an adopted PRE-RICH config byte payload into an authenticated ledger state. The root normative Constitution states infrastructure operators do not acquire discretionary economic authority; canonical truth must derive from defined verification predicates.

The previously audited governance model also lacks proof of:
- authentic and complete voting-start PRE balance/eligible denominator snapshot;
- binding governance entity IDs to Cardano credentials;
- vote/delegation actor credential authenticity;
- evidence reference authenticity/completeness;
- the adopted PRE-RICH config as Factory-consumable ledger state.

A valid SHA-256 commitment or deterministic replay establishes consistency of supplied bytes/history, not that the inputs were complete, authorized by authentic credentials, or published to canonical Cardano state.

### G1 disposition

**G1 remains BLOCKED: deterministic governance semantics/replay are present, but no Cardano-verifiable governance-to-ledger authority bridge or authenticated adopted application-config carrier was identified.**

Do not treat canonicalized Haskell replay as on-chain governance truth. Do not invent a credential mapping, PRE snapshot witness, event-to-UTxO bridge, config datum, signer/committee, or governance publication policy. The next normative/engineering gate must specify and authenticate these bindings before Factory can consume them.

No implementation or normative changes authorized by this audit; all V3 carrier, Reveal, economics, 500× and main remain untouched.


## 2026-12-20 addendum — reusable IMMORTAL/Cardano binding mechanisms reviewed

This pass searched the repository for an already implemented authority carrier, protocol declaration, adapter binding, or configuration UTxO that Issue #49 could reuse without inventing semantics.

### Candidate mechanisms and their exact limits

**A. Genesis regime carrier + one-shot mint policy** (`docs/COORDINATION/GENESIS-CARRIER-SINGLETON-AUTHORITY-v0.1.md`, `PRE-RICH/profile/GenesisCarrierMintPolicy.hs`, `PRE-RICH/onchain/GenesisRegimeCarrier.hs`):
- Reusable pattern: one-shot token identity anchored to a seed `TxOutRef`, with carrier validator conserving the token.
- Existing correction explicitly says one-shot-per-seed is not a global singleton: the seed is caller-supplied; validator datum supplies carrier policy/name and source identities; independent seeds may create parallel carriers; first-Issue consumer does not bind to the carrier.
- Hence it is a useful engineering pattern for a uniquely identified state object, but it does not solve adopted-governance provenance or Factory authorization as currently implemented.

**B. Protocol Declaration Layer** (`docs/04-guides/13_PROTOCOL_DECLARATION_LAYER_v0.1.md`):
- Correctly projects authoritative observations to public state/activity/operational/beacon declarations.
- Explicitly non-normative, presentation/observability only; cannot approve, create, or infer economic transitions.
- Not an authority bridge or candidate configuration carrier.

**C. Cardano Adapter boundary** (`docs/IMMORTAL-ADAPTER-PRE-RICH-COMPLETE-SYSTEM-MAP.md`, adapter docs):
- Adapter transports, realizes, observes and normalizes ledger evidence; it must not acquire economic authority.
- This is a good place for a typed proof/witness interface only after the normative authority predicate and ledger representation exist. The adapter cannot manufacture the missing authority.

**D. Existing PRE-RICH Registry datum and GameRoundCommitment** (`src/registryFlow.ts`, `plutus/Types.hs`, `plutus/Beacon.hs`):
- GameRoundCommitment binds gameId, roundId, configHash and protocolVersion with a domain-separated SHA-256 digest.
- Comments/source explicitly characterize it as integrity/binding only; it does not contain Materios data or derive/authenticate target origin.
- The canonical seven-field Registry datum does not store/authenticate that off-chain commitment. BeaconTarget remains caller-supplied. No safe reuse as an adopted config state without changing normative/ledger binding (not authorized here).

**E. Governance authority model** (`GOV-30` discussion draft):
- Explicitly non-normative/no implementation authorization. It distinguishes issuer, signer, verifier/appraiser, relying authority, admission gate and adapter executor.
- Useful vocabulary for cross-boundary review, not an already selected governance key/committee/envelope or trusted issuer mechanism. No adoption implied.

### Design boundary identified

The repository contains reusable *mechanics* (one-shot UTxO identity, deterministic commitment, ledger state-machine carrier, adapter witness transport), but no already-qualified *authority composition* that proves all of:
1. adopted proposal and exact application-config bytes/version;
2. authentic and complete PRE voting-start snapshot and voter credential binding;
3. finalization/challenge/adoption/conformance/canonicalization state;
4. canonical ledger publication of that adopted config;
5. Factory consuming exactly that canonical config and deriving the target under its approved rule.

The Constitution's anti-discretion rule means these mechanics cannot be composed by simply trusting a seed chooser, publisher signature, relayer, datum field, API or deterministic replay. Such a composition needs a normative decision defining authorized derivation and ledger-verifiable predicates.

### Result

No existing candidate can be reused as a plug-in to close G1/G2 today. The Genesis one-shot carrier is the closest state-identity pattern, but its own audited global authority binding remains OPEN; the protocol declaration is explicitly non-authoritative; the adapter is evidence/transport; and the round commitment is only integrity binding.

G1/G2 remain BLOCKED. No new key, quorum, datum, governance-to-UTxO bridge, round schedule, target function, source identity pin, validator/ABI, or deployment was invented or implemented.


## 2026-12-20 addendum — minimum governance contract vs Plutus/Factory boundary

Compared the normative-facing Phase 2 implementation contract, GOV-27/28/21/22/23 records, live Haskell governance modules/tests, and the Plutus tree/test boundary at the audited branch head.

### Contract and implemented Haskell boundary

- `docs/00-normative/GOVERNANCE_IMPLEMENTATION_CONTRACT_PHASE2.md` freezes linear PRE weight `V(P)=P`, direct non-recursive conserving delegation, quorum `Q/E >= 1/4` with abstentions in Q, ordinary approval `Y/(Y+N)>1/2`, kernel `>=2/3`, voting-start snapshot, 7d community review, 5d vote, 3d challenge/finality, and emergency active duration capped at 72h absent renewal. It requires canonical replay, event validity, and separation of approval/conformance/canonicalization.
- GOV-27 explicitly defines evidence refs as a structural non-empty gate, not proof that the evidence exists, is authentic, or substantively satisfies the gate; actor identity authentication is also a non-claim.
- GOV-28 records event schema, authorization actor matrix, ruleset version/commitment, predecessor and replay integration. Its own certification boundary distinguishes current-head compiled evidence from external evidence authenticity and production deployment.
- GOV-21/22/23 record finite challenge/finality and canonical-event-only replay/reference evidence, but those do not turn the Haskell governance projection into ledger authority.
- Current Haskell test suites exercise the governance state machine and canonical replay. These are executable off-chain semantic checks; they do not evidence a Plutus validator enforcing the same governance lifecycle on Cardano.

### Plutus boundary observed

Tree inspection at this branch head shows governance-specific Haskell modules and tests under `IMMORTAL/governance` and `plutus/test/GovernanceTest.hs` / `GovernanceCanonicalReplayTest.hs`, but no governance validator module or governance configuration carrier among the Plutus source/export modules. The Plutus test named GovernanceTest imports the Haskell `Governance` module, so its assertions test that state machine, not on-chain enforcement.

The current Factory/Registry path therefore has no evidenced Plutus predicate to:
1. authenticate snapshot origin/completeness and PRE credential-to-entity mapping;
2. validate vote actor credentials against that snapshot;
3. check quorum/approval/finality/challenge and adoption/conformance/canonicalization lifecycle on ledger;
4. bind the exact adopted PRE-RICH configuration payload/version to a canonical on-chain carrier;
5. make Factory consume that carrier and derive its round target from it.

### Minimum normative gap (not a proposed implementation)

To progress G1, a normative decision must first state the authoritative relation between (a) canonical governance replay and its evidence, (b) a specific adopted application-config digest/version, and (c) the ledger carrier consumed by Factory. It must also state what evidence is cryptographically checked on-chain versus what is accepted as a typed observation, and define fail-closed behavior for absent, stale, conflicting, or revoked records.

This is an identification of missing predicates, not authorization to select a key/committee, voting credential scheme, datum schema, serialization migration, Plutus validator, or Factory interface. Existing GOV-27 evidence refs and SHA commitment are not adequate by themselves to bridge that gap.

**Disposition:** G1 remains BLOCKED. G2 remains BLOCKED separately: target origin/round-to-checkpoint derivation and Materios source identity/finality policy are not authenticated by the governance contract. No source, ABI, economics, V3, Reveal, 500× or deployment changes made.


## 2026-12-20 addendum — PRE snapshot boundary and voter credential binding

Focused source inspection of the frozen Phase 2 contract and `IMMORTAL/governance/Governance.hs` / `GovernanceAuthorization.hs` establishes the following precise distinction.

### Normative-facing snapshot semantics

The Phase 2 contract requires eligibility and weight to be frozen at the voting-start snapshot, with linear PRE weight `V(P)=P`, direct non-recursive conserving delegation, and deterministic quorum/approval predicates. It names the snapshot timing point (“voting start”), but does not specify a cryptographic PRE distribution artifact or a Cardano ledger boundary proof.

### Data representation and validation in the inspected Haskell model

- `EntityId` is an `Integer`; `Snapshot` contains `snapshotId`, `snapshotAt`, and caller-supplied `[(EntityId, Weight)]`.
- `snapshotValid` checks nonnegative timestamp, positive weights, and distinct entity IDs. It does not check a Cardano network/slot/block hash, PRE policy ID/asset name, total supply conservation, complete UTxO-derived aggregation, or a credential-to-entity binding.
- `Vote` records proposal ID, voter EntityId, choice and timestamp; it has no credential/signature/transaction-context field. `Delegation` similarly records entity IDs only.
- `GovernanceAuthorization.authorizationValid` maps event types to actor classes (e.g. `Voter`, `Delegate`); it does not authenticate the actor's Cardano credential. `evidenceValid` accepts nonempty evidence-reference strings, not authenticated evidence.

### Minimum missing predicates (identification only)

Before G1 can claim trustless PRE governance, a future normative specification must define and independently review at least:

1. **Snapshot boundary identity:** exact network, PRE asset identity (policy ID + asset name), voting-start ledger point (slot plus block/hash identity), and ruleset/proposal binding.
2. **Distribution completeness/authenticity:** proof that eligible entity leaves and linear PRE quantities are complete and aggregate to the PRE quantity at that exact boundary, including explicit treatment of excluded/controlled addresses and multi-address aggregation.
3. **Canonical entity identity:** deterministic mapping from each governance EntityId to the Cardano credential(s) controlling the counted PRE; split/duplicate identities cannot inflate weight.
4. **Vote/delegation authorization:** a verifiable credential witness and binding to the snapshot leaf for every actor action, plus duplicate-vote and delegated/direct exclusivity enforcement at the authoritative boundary.
5. **Verification boundary:** explicit distinction between cryptographically verified on-chain predicates and typed external observations; fail closed for missing, stale, wrong-network, wrong-asset, replayed, conflicting or revoked proof/authority.

The frozen linear voting semantics do not themselves select a snapshot technology, credential scheme, key/committee, custody model or transfer regime. No such choice is authorized by this audit. The PRE staking/reward specification is separate and cannot be used to infer governance eligibility or cadence.

**Disposition:** G1 remains BLOCKED. This addendum narrows the missing requirement to source authenticity/completeness and entity-to-credential authorization, not to the already-frozen vote arithmetic. G2 remains independently BLOCKED. Documentation-only; no validator, datum, ABI, source, economics, V3, Reveal, 500×, deployment or `main` changes.


## 2026-12-20 addendum — existing M1 PRE index prototype versus authority qualification

A fresh recursive-tree/source review found that the branch already contains a substantial **test-only PRE index/reducer prototype**; this corrects the earlier summary that no PRE snapshot indexer code was present. Relevant files include `audit/cardano-integration/preSnapshotUtxoIndex.mjs`, `ogmiosV7PreSnapshotAdapter.mjs`, `ogmiosV7ChainSyncClient.mjs`, `preSnapshotDualReplicaRunner.mjs`, `preSnapshotReplicaConformance.mjs`, `preSnapshotWholeUtxoBootstrap.mjs`, and `preSnapshotKupoParity.mjs`, with corresponding Node tests.

### What the current code supports (source inspection)

- Reducer/index representation uses exact policy ID + asset name, TxIn references, exact integer quantities and chain points; block application and rollback are modeled.
- Ogmios v7 adapter normalizes block/transaction data and address bytes; the dual-replica runner requires two distinct loopback endpoint and node-instance identifiers and compares canonical snapshot bytes/digests at an externally fixed point.
- Whole-UTxO bootstrap pins a ledger session to a point and verifies that point remains stable during the query. Its own test asserts manifest labels `CANDIDATE_ONLY_NO_SOURCE_COMPLETENESS_PROOF` and `NOT_ESTABLISHED`; the implementation comments explicitly say it does not authenticate node/network/genesis or response completeness, and rejects Byron-bearing PRE outputs as unqualified.
- Kupo parity compares a reducer state to a separately indexed result at a matching checkpoint. It is useful differential evidence, but the checkpoint and completeness/authenticity of the Kupo result remain external assumptions; it is not a consensus proof.
- Replica byte-identical output demonstrates implementation agreement at a selected point, not independent SPO signer authority, canonical chain selection, or completeness against the ledger. Distinct loopback endpoints/instance labels alone do not establish operator/stake independence.

### Qualification status — do not conflate layers

The prototype provides a meaningful M1 engineering harness and can test deterministic extraction/replay/rollback and cross-index parity. Source inspection does **not** establish that its tests were executed in this audit, that two independently operated Mithril signers ran it, that a custom PRE certification module was deployed, or that a Mithril certificate for this message exists. No Plutus verifier/on-chain certification carrier was identified in the audited governance/Factory boundary. Production governance entity-to-credential mapping is still absent; current M1 raw-address identity remains explicitly test-only.

**Disposition:** M1 reducer/index experiment is implemented in the branch as test code, but G1 trustless governance remains BLOCKED. The next evidence milestone is execution against controlled real Cardano node replicas at one fixed point, with independently derived whole-UTxO/reference parity and rollback/fork cases, followed separately by signer independence/custom Mithril module and on-chain verifier feasibility. Do not promote test results to governance authority, and do not change GOV rules, select credentials, or implement/deploy the Factory bridge here.


## 2026-12-20 addendum — executable CI scope and live-node gate

The workflow `.github/workflows/m1-a-pre-snapshot-tests.yml` is an enabled push-path workflow for the M1-A reducer/Ogmios/WAL test files and also has `workflow_dispatch`. It runs Node 22, installs `ws@8.18.3` and `@cardanosolutions/json-bigint@1.0.1`, invokes `npm run test:pre-snapshot-index`, then parses modules with `node --check`. This workflow is a **unit/integration harness on GitHub-hosted runner**, not a real two-Cardano-node live qualification: the shown workflow does not provision Cardano nodes, Kupo, Mithril signer/aggregator, or an authoritative fixed-point source.

Recent docs-only commits do not match its listed `paths` filter; the workflow can be manually dispatched, but this audit has not dispatched it and has not claimed its test suite PASS. A separate Flux Point DoD Pilot run is observed in progress for HEAD `d3623be76aced35245e51e5bca0f6793e1174825`; it is unrelated evidence and does not qualify M1-A.

**Next qualification gate:** first obtain a successful M1-A workflow run tied to the exact code SHA; then prepare a separately controlled live-node environment and fixed-point run with independently derived Kupo/reference snapshot, deliberate rollback/fork divergence tests, and recorded node/genesis/network identities. The latter must be reported as its own evidence packet. Do not infer production authority from unit CI.
