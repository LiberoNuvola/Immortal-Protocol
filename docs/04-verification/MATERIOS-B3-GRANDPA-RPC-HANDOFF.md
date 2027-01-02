# Materios B3 — standard GRANDPA RPC handoff

> Reference-only handoff. This document does not claim that the upstream Materios node has been modified.

## Finding

The locked Polkadot SDK provides the standard GRANDPA RPC:

`grandpa_proveFinality(blockNumber)`

which returns SCALE-encoded `FinalityProof<Block::Header>`.

The same RPC module also provides:

`grandpa_subscribeJustifications`

The current Materios node already depends on `sc-consensus-grandpa-rpc` but its `create_full` RPC assembly does not currently merge that module.

## Exact SDK proof object

The SDK's `FinalityProof<Header>` contains:

- `block: Header::Hash` — the block whose justification is supplied;
- `justification: Vec<u8>` — SCALE-encoded `GrandpaJustification<Header>`;
- `unknown_headers: Vec<Header>` — ordered headers between the requested block and the justification target.

The RPC therefore returns an outer proof object, not the inner justification directly.

The inner `GrandpaJustification` contains:

- `round: u64`;
- `commit`;
- `votes_ancestries`.

The existing IMMORTAL GRANDPA verifier operates on that inner justification and separately verifies ancestry.

## Materios service wiring

The current Materios `new_partial()` already creates:

`grandpa_block_import`

and:

`grandpa_link`.

The standard SDK wiring would use:

```rust
let justification_stream = grandpa_link.justification_stream();
let shared_authority_set = grandpa_link.shared_authority_set().clone();
let shared_voter_state = sc_consensus_grandpa::SharedVoterState::empty();

let finality_proof_provider =
    sc_consensus_grandpa::FinalityProofProvider::new_for_service(
        backend.clone(),
        Some(shared_authority_set.clone()),
    );
```

The same `shared_voter_state` must be passed to the GRANDPA voter and retained for the RPC setup.

The RPC dependencies then carry:

```rust
grandpa: GrandpaDeps {
    shared_voter_state,
    shared_authority_set,
    justification_stream,
    subscription_executor,
    finality_provider,
},
```

where `GrandpaDeps` is the node-RPC-side dependency container.

## Minimal upstream change

The Materios node should merge the standard GRANDPA RPC module into `create_full` rather than implementing a second finality protocol.

Conceptually:

```rust
use sc_consensus_grandpa_rpc::Grandpa;

module.merge(
    Grandpa::new(
        subscription_executor,
        shared_authority_set,
        shared_voter_state,
        justification_stream,
        finality_proof_provider,
    )
    .into_rpc(),
)?;
```

The exact type aliases/import paths should follow the crate's current API at the Materios-locked SDK revision.

The node's existing `FullDeps<C, P>` must therefore be extended with the GRANDPA RPC dependencies.

## Standard-node evidence route

The pinned Substrate SDK exposes block data as `SignedBlock`, whose `justifications` field is populated from the node's local blockchain backend. This gives the Adapter a second, non-Materios-specific evidence source:

```
chain_getBlock(finalized_hash)
        |
        +--> block.header
        |
        +--> justifications[[engine_id, encoded_justification]]
                         |
                         +--> engine `FRNK` (GRANDPA)
```

This route is preferable to treating the absence of `grandpa_proveFinality` as a missing protocol capability. It uses a standard Substrate read surface already present in the node stack. The response remains untrusted transport evidence: the Adapter must decode the GRANDPA justification and verify signatures, quorum, ancestry, and the authority-set provenance before crossing the B3-A verified boundary.

A block may legitimately have no stored justification. Therefore the implementation keeps `grandpa_proveFinality` as the first source and `chain_getBlock.justifications` as the fallback, rather than assuming every finalized block carries a justification.

## B3 evidence contract

The adapter must request the proof for the exact block number belonging to the exact checkpoint under verification.

A valid capture binds:

`requestedBlockNumber -> requestedBlockHash`

by fetching the header at the checkpoint hash and requiring the proof's target/covered block relation to match the checkpoint.

The proof transport is untrusted evidence.

It must not be interpreted as:

- proof of canonicality merely because the RPC returned bytes;
- proof that the caller selected the canonical checkpoint;
- proof that the authority set supplied separately is authentic.

Independent verification remains mandatory.

## Relation to the existing IMMORTAL verifier

The expected pipeline is:

```
grandpa_proveFinality(blockNumber)
          |
          v
SCALE FinalityProof<Block::Header>
          |
          +--> outer block hash
          |
          +--> inner GrandpaJustification bytes
          |
          +--> unknown ancestry headers
          |
          v
independent SCALE decode
          |
          v
existing GRANDPA verifier
          |
          +--> target hash/number
          +--> signer uniqueness
          +--> signatures
          +--> quorum
          +--> ancestry
          |
          v
verified finality result
```

The existing verifier's current trust boundary still requires a verified authority state. Therefore POC-1 remains incomplete until the authority-set provenance/transition boundary is independently authenticated.

## Failure modes that must stay explicit

- RPC unavailable: transport failure, not finality failure;
- RPC returns `null`: no finality proof available;
- proof target differs from requested checkpoint: reject;
- malformed outer SCALE: reject;
- malformed inner justification SCALE: reject;
- invalid signatures/quorum/ancestry: reject;
- authority-set provenance unresolved: remain OPEN;
- proof from a non-canonical block: reject at the outer checkpoint/finality binding layer.

## Current status

- Standard `grandpa_proveFinality` primitive: **FOUND**
- Exact outer `FinalityProof` shape: **FOUND**
- IMMORTAL transport client: **IMPLEMENTED**
- Upstream Materios node exposing standard GRANDPA RPC: **NOT PRESENT IN CURRENT `main` RPC ASSEMBLY**
- Upstream RPC patch: **DEFINED / NOT APPLIED**
- Independent GRANDPA SCALE decoding: **IMPLEMENTED**
- Independent GRANDPA signature/quorum/ancestry verification: **IMPLEMENTED against authenticated authority state**
- Standard outer FinalityProof decoding + checkpoint bridge verification: **IMPLEMENTED**
- Canonical authority-set provenance: **OPEN**
- Real finalized Materios proof fixture: **OPEN**

## Exact current-node integration point

A fresh inspection of Materios `partnerchain/node/src/service.rs` shows that the node already constructs:

- `grandpa_block_import`;
- `grandpa_link`;
- the GRANDPA network protocol;
- the GRANDPA voter.

The RPC builder currently captures only `client` and `transaction_pool`, then calls `crate::rpc::create_full(deps)`. It does not pass the GRANDPA link into RPC construction.

Therefore the missing wiring is narrower than adding GRANDPA consensus itself.

The service-side integration must retain/derive, before `grandpa_link` is moved into the voter:

```rust
let justification_stream = grandpa_link.justification_stream();
let shared_authority_set = grandpa_link.shared_authority_set().clone();
let shared_voter_state = SharedVoterState::empty();

let finality_proof_provider =
    sc_consensus_grandpa::FinalityProofProvider::new_for_service(
        backend.clone(),
        Some(shared_authority_set.clone()),
    );
```

and place those values into `FullDeps` for the RPC builder.

The existing voter setup must continue to receive the original `grandpa_link`; the RPC integration must not replace or duplicate the consensus link.

The node RPC module should then instantiate the SDK GRANDPA handler with:

```rust
sc_consensus_grandpa_rpc::Grandpa::new(
    subscription_executor,
    shared_authority_set,
    shared_voter_state,
    justification_stream,
    finality_proof_provider,
).into_rpc()
```

The exact `SubscriptionTaskExecutor` value comes from the RPC builder closure supplied by `spawn_tasks`.

### Important correction

The current Materios `node/Cargo.toml` **already contains**:

`sc-consensus-grandpa-rpc = { workspace = true }`

so no new dependency is required in the node crate. The blocker is registration/wiring, not dependency availability.

### Self-hosted route — no paid managed service required

The public Materios Gateway is a separate service layer. Its published README lists billing controls for selected gateway endpoints, but it does not publish `grandpa_proveFinality` as a paid API. The Materios node itself is published as open source and the project documents running a full node locally; full-validator operation is described as invite-only. Therefore there is no evidence in the published materials that B3-A requires paying for `grandpa_proveFinality` itself.

The practical non-managed route is to run a compatible Materios full node locally, wire the standard GRANDPA RPC into that node, and point the IMMORTAL Adapter at the local endpoint. This avoids dependence on the public RPC surface and does not change the cryptographic requirement: the Adapter still verifies the raw proof independently.

This is an infrastructure route, not a new consensus rule and not a bypass of the B3 evidence contract.

### B3 consequence

Once this wiring exists in a self-hosted or upstream build, the standard RPC can produce the SDK-native `FinalityProof` bytes. That still does not close B3: the IMMORTAL side must independently decode the outer proof, bind its target block/hash, decode and verify the inner GRANDPA justification against the authenticated authority-set state, and connect that finality result to the selection/enactment transition.

Status remains:

**standard RPC dependency FOUND; node registration/wiring NOT PRESENT in current upstream main; self-hosted integration is the actionable route; real proof fixture OPEN.**

## Live Preprod finding — 2026-10-11

A real finalized-state capture was executed against:

`https://materios.fluxpointstudios.com/preprod-rpc`

The live capture succeeded for the checkpoint envelope and recorded:

- finalized block: `2236627`
- finalized hash: `0xea192be56ca72c6824f824abe8dc55441681ff8fe3d12cd4a6de67628b0a027b`
- state root: `0x0d694f1102edd3214a61ace3027aaea594162680fd550aa984c075f434badef3`
- GRANDPA set id: `3976`
- GRANDPA authority count: `5`

The same capture reported:

`grandpa_proveFinality` → `unavailable`

This is an infrastructure/surface limitation of the public Preprod RPC, not a finality-verifier failure.

### Exact upstream wiring identified

The repository already depends on the pinned `sc-consensus-grandpa-rpc`, but the current `partnerchain/node/src/service.rs` does not construct a `FinalityProofProvider` or pass GRANDPA RPC dependencies into `node_rpc::FullDeps`.

The missing step is therefore both to construct the provider from the existing `grandpa_link`/backend and to pass those dependencies through `node_rpc::FullDeps`, then merge the standard GRANDPA RPC:

`Grandpa::new(subscription_executor, shared_authority_set, shared_voter_state, justification_stream, finality_proof_provider).into_rpc()`

This is the standard API shape from the pinned `polkadot-stable2409-4` SDK. No new finality protocol or custom proof format is required.

### Acceptance after upstream deployment

A new real Preprod capture must show:

1. `grandpa_proveFinality(block_number)` returns non-null SCALE `FinalityProof<Block::Header>`.
2. The proof decodes independently.
3. Its target block is bound to the captured finalized checkpoint.
4. The embedded GRANDPA justification verifies against the authenticated authority set and set id.
5. All required ancestry headers verify.
6. Only after 1–5 may the result cross the IMMORTAL `VerifiedAuthoritySetTransition` boundary.

Until these conditions hold, B3-A remains OPEN.


### Exact upstream patch shape

**`partnerchain/node/src/rpc.rs`**

Extend `FullDeps` with a GRANDPA dependency bundle:

```rust
pub struct GrandpaDeps<B> {
    pub shared_voter_state: sc_consensus_grandpa::SharedVoterState,
    pub shared_authority_set:
        sc_consensus_grandpa::SharedAuthoritySet<
            <Block as sp_runtime::traits::Block>::Hash,
            <Block as sp_runtime::traits::Block>::Header::Number,
        >,
    pub justification_stream:
        sc_consensus_grandpa::GrandpaJustificationStream<Block>,
    pub subscription_executor:
        sc_rpc::SubscriptionTaskExecutor,
    pub finality_proof_provider:
        std::sync::Arc<
            sc_consensus_grandpa::FinalityProofProvider<B, Block>,
        >,
}
```

The `create_full` bounds must additionally provide the backend required by `FinalityProofProvider`, and the function must merge:

```rust
use sc_consensus_grandpa_rpc::{
    Grandpa,
    GrandpaApiServer,
};

module.merge(
    Grandpa::new(
        grandpa.subscription_executor,
        grandpa.shared_authority_set,
        grandpa.shared_voter_state,
        grandpa.justification_stream,
        grandpa.finality_proof_provider,
    )
    .into_rpc(),
)?;
```

**`partnerchain/node/src/service.rs`**

Immediately after `grandpa_block_import/grandpa_link` are created, derive:

```rust
let shared_authority_set =
    grandpa_link.shared_authority_set().clone();

let justification_stream =
    grandpa_link.justification_stream();

let shared_voter_state =
    sc_consensus_grandpa::SharedVoterState::empty();

let finality_proof_provider =
    sc_consensus_grandpa::FinalityProofProvider::new_for_service(
        backend.clone(),
        Some(shared_authority_set.clone()),
    );
```

Pass these into `crate::rpc::FullDeps`. Reuse the same `shared_voter_state` in `GrandpaParams` rather than constructing an unrelated second instance.

No selector logic, no new proof format, and no change to consensus rules is involved.


## 2027-01-02 — capture integration and exact SDK proof semantics

The capture implementation now prefers `grandpa_proveFinality(B)` for the
exact finalized checkpoint `B` observed through the primary reference RPC.
It decodes the complete SCALE `FinalityProof<Header>`, preserves the outer
`block = F`, embedded justification, and ordered `unknown_headers` in
`(B,F]`, then invokes the existing `verifyFinalityProof` boundary.

The behavior is pinned against Polkadot SDK revision
`c455194a2ae2f613c1c671e00dbf397b83ed8171`:
`FinalityProof.block` identifies the descendant block `F` justified by the
inner GRANDPA justification; the returned headers bridge the requested block
`B` to `F`. The capture must not reinterpret `F` as `B` or discard
`unknown_headers`.

If `grandpa_proveFinality` is unavailable, the capture falls back to an
attached or subscribed FRNK justification. That fallback is explicitly bound
only to its own target block, with an empty outer bridge; it does not claim to
prove the later primary finalized head.

The evidence packet now records the requested checkpoint, proof transport,
outer-proof digest (when available), target block, complete unknown-header
summary, and whether the checkpoint-to-target bridge passed. Two negative
tests additionally reject a missing bridge and a first header disconnected
from the requested checkpoint. The workflow now executes the full
`poc/materios-grandpa` test suite, not only TypeScript typechecking.

**Trust boundary unchanged:** GRANDPA signatures/quorum and both ancestry paths
are checked against the authority snapshot returned by Materios
`state_call`. That snapshot is still untrusted RPC evidence. A passing capture
does not authenticate the genesis authority set, authority-set transitions,
or the semantic binding from a PRE-RICH round to a checkpoint. B3-A remains
OPEN until those proofs are independently authenticated. This capture also
does not implement a multi-fragment authority-transition chain across several
set changes.

No upstream Materios node RPC wiring was changed by this patch. No live capture,
workflow run, Cardano transaction, deployment, or V3 modification is claimed.


## 2027-01-02 — consolidated validation evidence for B3-A / B3-B

The validation was executed by GitHub Actions run
[#221](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53276798913)
on code commit `ba461898da646586a4f1233d469c86115890011b`. The branch head
subsequently received documentation-only commits; no executable code changed
after this tested code commit.

### Final job results

| Job | Final result | Exact interpretation |
|---|---|---|
| `checkpoint-typescript` | **PASS** | Existing checkpoint collector typecheck and tests passed. |
| `real-grandpa-witness` | **FAIL CLOSED / BLOCKED** | The public Materios endpoints expose no justification source. |
| `finalized-state-capture` | **PASS** | Finalized-head observation artifact captured. |
| `verifier` | **PASS** | Rust storage/execution verifier test suite completed successfully. |
| `live-storage-proof` | **PASS** | A recent certified receipt storage proof and related event proofs were captured and Rust-verified. |
| `live-execution-proof` | **SKIPPED** | Its explicit opt-in dispatch input was not set. |

The overall workflow conclusion is **FAIL** because `real-grandpa-witness`
is required and did not obtain a justification. The other jobs' PASS results
must not be discarded or conflated with that failure.

### B3-A — public RPC capability blocker

Inside `real-grandpa-witness`:

- GRANDPA TypeScript `typecheck`: **PASS**.
- GRANDPA Vitest suite: **15 test files, 147 tests PASS**.
- Both public RPC endpoints returned `justifications: null` for their
  reported finalized heads.
- The dense scan over the configured 768-block lookback found no attached
  FRNK justification.
- `grandpa_proveFinality`: **METHOD_NOT_FOUND**.
- `grandpa_subscribeJustifications`: **METHOD_NOT_FOUND**.
- The capture emitted `MateriosGrandpaRpcCapabilityDiagnostic.json` with
  `BLOCKED_GRANDPA_RPC_METHODS_NOT_EXPOSED` and exited non-zero.

This is an external RPC capability blocker, not a successful live finality
verification and not evidence that the SDK decoder rejected a valid proof:
the endpoint supplied no outer proof or justification to decode. The
machine-readable diagnostic was uploaded as artifact
[Materios GRANDPA witness diagnostic](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53276798913/artifacts/18456747492).

### B3-B — what the successful live storage job actually proved

The storage job did **not** close the historical PRE-RICH AnchorRecord proof.
It discovered a recent certified receipt and verified a different storage
object:

- receipt ID:
  `0x2139ecd606575065f37a2920fa302067136dbe2307fb7b79741393771a31dd28`;
- `AvailabilityCertified` block: **3,400,206**;
- certified block hash:
  `0xf78d70cd4d620a4e317b3247de1ae915819b5591e97f5eb495ff53eadf8c475f`;
- certification hash:
  `0xf89b60e64a49518b9efc12cfdfef0a521d4af84e0e6805c51472759730814ece`;
- receipt storage proof: **11 nodes**, **3,634 SCALE bytes**;
- evidence SHA-256:
  `0x1e2e393b250c06925e8ba13f67a41773e2b9ca87be08d48d1e902a9686083b94`;
- the Rust verifier reported `SUBSTRATE_STORAGE_PROOF_VALID=true`,
  `B3_B_STORAGE_PROOF_VALID=true`, and `B3_B_RESULT=PASS`.

The same run captured `System.Events` storage proofs for
`ReceiptSubmitted` at block **3,400,205** and
`AvailabilityCertified` at block **3,400,206**. Both proofs passed the Rust
storage verifier. The event-derived signer set matched the event indexer and
met the observed on-chain threshold (2 of 3 committee members).

The job's independent historical-retention probe still observed
`UnknownBlock: State already discarded` for both public endpoints at block
**2,507,143**, for both `state_getStorage` and `state_getReadProof`. The two
endpoints reported the same Materios genesis hash, so this is not explained by
a chain-identity mismatch.

**Boundary:** this PASS demonstrates that the live capture pipeline and Rust
Substrate storage-proof verifier work for a recent receipt and its event
records. It does not prove `OrinqReceipts::Anchors[anchor_id]` at the historic
PRE-RICH anchor block **1,856,408**, does not prove the anchor's round binding,
and does not change the result of Issue #174. B3-B's required historical
AnchorRecord proof remains **BLOCKED**.

Artifact:
[Materios B3-B live storage proof](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/53276798913/artifacts/18457273163).

### Upstream RPC handoff

The exact SDK-native node wiring patch has been prepared in
[ MATERIOS-B3-GRANDPA-UPSTREAM-RPC-WIRING-PATCH-2027-01-02.md ](https://github.com/LiberoNuvola/Immortal-Protocol/blob/work/b3a-finality-proof-capture-20270102/docs/04-verification/MATERIOS-B3-GRANDPA-UPSTREAM-RPC-WIRING-PATCH-2027-01-02.md).

The Materios source inspection found that the node already declares
`sc-consensus-grandpa-rpc` and creates `grandpa_link`, but its RPC extension
builder only passes `client` and `pool`. The handoff describes how to reuse
the same shared authority set, justification stream and voter state, and
register the SDK `Grandpa` module.

The connected GitHub account currently has read-only access to
`Flux-Point-Labs/materios` (`pull: true`, `push: false`). Therefore the
patch is **not applied upstream** and no Materios branch or PR was created.
The next external action requires a Materios maintainer or a GitHub connection
with write permission. No node was rebuilt or deployed.

### Updated conclusion

- Full outer `FinalityProof` capture integration and negative bridge tests:
  **IMPLEMENTED**.
- GRANDPA verifier typecheck and local/adversarial tests: **PASS (147/147)**.
- Rust storage verifier suite: **PASS**.
- Recent-receipt storage proof and recent event proofs: **PASS**, but not the
  historical PRE-RICH `AnchorRecord`.
- Real Materios GRANDPA witness: **BLOCKED by public RPC capability**.
- Genesis authority bootstrap and authority-set transition provenance:
  **OPEN**.
- Historical PRE-RICH anchor storage proof: **BLOCKED**.
- Round → checkpoint → anchor semantic binding: **OPEN**.

**B3-A and complete B3 remain NOT QUALIFIED.** A passing component test or a
recent receipt proof does not promote the full publisher-independent beacon
path to production readiness.

No Materios source file, branch, CI run, node process, public RPC configuration,
Cardano transaction, production deployment, or Plutus V3 code was changed by
this work.
