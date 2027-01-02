# Materios B3-A — upstream standard GRANDPA RPC wiring patch

**Status:** IMPLEMENTATION HANDOFF / NOT APPLIED TO MATERIOS  
**Inspection snapshot:** `Flux-Point-Labs/materios` `main` at `da43bd781511546659d503b3adf6b9499626d60f` (2027-01-01)  
**SDK lock:** `polkadot-stable2409-4`, commit `c455194a2ae2f613c1c671e00dbf397b83ed8171`  
**Scope:** expose the SDK-native read-only GRANDPA RPC module on a Materios node; no consensus, runtime, selector or storage semantics change.

## 1. Verified source findings

At the inspected Materios commit:

- `partnerchain/node/Cargo.toml` already declares `sc-consensus-grandpa-rpc = { workspace = true }`.
- `partnerchain/Cargo.toml` pins the SDK workspace dependencies to `polkadot-stable2409-4`.
- `partnerchain/Cargo.lock` resolves that SDK tag to `c455194a2ae2f613c1c671e00dbf397b83ed8171`.
- `partnerchain/node/src/service.rs` creates `(grandpa_block_import, grandpa_link)` and later moves `grandpa_link` into `GrandpaParams`.
- The current `rpc_extensions_builder` captures only `client` and `pool`, then calls `crate::rpc::create_full`.
- `partnerchain/node/src/rpc.rs` currently merges System, Orynq receipts and MOTRA RPC modules, but not GRANDPA.

The dependency is present; this is a service/RPC wiring omission. No Cargo dependency or lockfile edit should be necessary.

## 2. SDK contract verified at the locked revision

The pinned SDK's `sc-consensus-grandpa-rpc::Grandpa::new` takes, in order:

1. `sc_rpc::SubscriptionTaskExecutor`;
2. the shared GRANDPA authority set;
3. the shared voter state;
4. `GrandpaJustificationStream<Block>`;
5. `Arc<FinalityProofProvider<Backend, Block>>`.

The same SDK revision exposes:

- `LinkHalf::shared_authority_set()`;
- `LinkHalf::justification_stream()`, which returns a clone of the stream;
- `SharedVoterState::clone()`;
- `FinalityProofProvider::new_for_service(backend.clone(), Some(shared_authority_set.clone()))`.

The `spawn_tasks` RPC builder is explicitly a `Fn(SubscriptionTaskExecutor) -> Result<RpcModule<...>>`. Therefore the closure must name and forward that executor; it must not discard it.

Primary source references:

- [Materios node service.rs at inspected commit](https://github.com/Flux-Point-Labs/materios/blob/da43bd781511546659d503b3adf6b9499626d60f/partnerchain/node/src/service.rs)
- [Materios node rpc.rs at inspected commit](https://github.com/Flux-Point-Labs/materios/blob/da43bd781511546659d503b3adf6b9499626d60f/partnerchain/node/src/rpc.rs)
- [Materios node Cargo.toml](https://github.com/Flux-Point-Labs/materios/blob/da43bd781511546659d503b3adf6b9499626d60f/partnerchain/node/Cargo.toml)
- [SDK GRANDPA RPC constructor](https://github.com/paritytech/polkadot-sdk/blob/c455194a2ae2f613c1c671e00dbf397b83ed8171/substrate/client/consensus/grandpa/rpc/src/lib.rs)
- [SDK GRANDPA finality proof provider](https://github.com/paritytech/polkadot-sdk/blob/c455194a2ae2f613c1c671e00dbf397b83ed8171/substrate/client/consensus/grandpa/src/finality_proof.rs)
- [SDK spawn_tasks RPC builder contract](https://github.com/paritytech/polkadot-sdk/blob/c455194a2ae2f613c1c671e00dbf397b83ed8171/substrate/client/service/src/builder.rs)

## 3. Exact change — `partnerchain/node/src/rpc.rs`

Add these imports alongside the current imports:

```rust
use sc_client_api::backend::Backend;
use sc_consensus_grandpa::{
    FinalityProofProvider,
    GrandpaJustificationStream,
    SharedAuthoritySet,
    SharedVoterState,
};
use sc_consensus_grandpa_rpc::{Grandpa, GrandpaApiServer};
use sc_rpc::SubscriptionTaskExecutor;
use sp_runtime::traits::{Block as BlockT, NumberFor};
```

Add the dependency bundle and extend `FullDeps`:

```rust
/// GRANDPA RPC dependencies shared with the node's running voter.
pub struct GrandpaDeps<BE> {
    pub shared_voter_state: SharedVoterState,
    pub shared_authority_set:
        SharedAuthoritySet<Block::Hash, NumberFor<Block>>,
    pub justification_stream: GrandpaJustificationStream<Block>,
    pub subscription_executor: SubscriptionTaskExecutor,
    pub finality_proof_provider:
        Arc<FinalityProofProvider<BE, Block>>,
}

/// Full client dependencies.
pub struct FullDeps<C, P, BE> {
    /// The client instance to use.
    pub client: Arc<C>,
    /// Transaction pool instance.
    pub pool: Arc<P>,
    /// SDK-native GRANDPA RPC dependencies.
    pub grandpa: GrandpaDeps<BE>,
}
```

Change the function signature from `create_full<C, P>(deps: FullDeps<C, P>)` to:

```rust
pub fn create_full<C, P, BE>(
    deps: FullDeps<C, P, BE>,
) -> Result<RpcModule<()>, Box<dyn std::error::Error + Send + Sync>>
where
    C: ProvideRuntimeApi<Block>
        + HeaderBackend<Block>
        + HeaderMetadata<Block, Error = BlockchainError>
        + Send
        + Sync
        + 'static,
    C::Api: substrate_frame_rpc_system::AccountNonceApi<Block, AccountId, Nonce>,
    C::Api: orinq_receipts_primitives::OrinqReceiptsApi<Block, AccountId>,
    C::Api: motra_primitives::MotraApi<Block>,
    C::Api: sp_block_builder::BlockBuilder<Block>,
    P: TransactionPool + Send + Sync + 'static,
    BE: Backend<Block> + Send + Sync + 'static,
{
```

In the function body, destructure `grandpa` too:

```rust
let FullDeps { client, pool, grandpa } = deps;
```

Then merge the standard SDK GRANDPA RPC module after the existing Materios RPC modules:

```rust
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

Keep the System, Orynq receipts and MOTRA registrations unchanged.

## 4. Exact change — `partnerchain/node/src/service.rs`

In `new_full`, after `enable_grandpa` is read and before the RPC extensions builder is created, retain the shared GRANDPA components **before** `grandpa_link` is moved into `GrandpaParams`:

```rust
let shared_authority_set = grandpa_link.shared_authority_set().clone();
let justification_stream = grandpa_link.justification_stream();
let shared_voter_state = SharedVoterState::empty();

let finality_proof_provider =
    sc_consensus_grandpa::FinalityProofProvider::new_for_service(
        backend.clone(),
        Some(shared_authority_set.clone()),
    );
```

Replace the existing RPC extensions builder with:

```rust
let rpc_extensions_builder = {
    let client = client.clone();
    let pool = transaction_pool.clone();
    let shared_authority_set = shared_authority_set.clone();
    let justification_stream = justification_stream.clone();
    let shared_voter_state = shared_voter_state.clone();
    let finality_proof_provider = finality_proof_provider.clone();

    Box::new(move |subscription_executor| {
        let deps = crate::rpc::FullDeps {
            client: client.clone(),
            pool: pool.clone(),
            grandpa: crate::rpc::GrandpaDeps {
                shared_voter_state: shared_voter_state.clone(),
                shared_authority_set: shared_authority_set.clone(),
                justification_stream: justification_stream.clone(),
                subscription_executor,
                finality_proof_provider: finality_proof_provider.clone(),
            },
        };
        crate::rpc::create_full(deps).map_err(Into::into)
    })
};
```

Finally, in the existing `GrandpaParams` initializer, replace:

```rust
shared_voter_state: SharedVoterState::empty(),
```

with:

```rust
shared_voter_state: shared_voter_state.clone(),
```

This last change is security/correctness relevant to RPC behavior: `grandpa_roundState` and the voter must observe the **same** shared voter-state instance. Creating a second empty instance would leave the RPC round-state view permanently uninitialized even while the voter is running.

The existing `grandpa_link` remains the link passed to `GrandpaParams`; the RPC obtains only the link's shared authority-set handle and a cloned justification stream. The voter is not replaced, duplicated or bypassed.

## 5. Expected RPC surface

The merged SDK module registers only its standard GRANDPA read surfaces:

- `grandpa_roundState`;
- `grandpa_subscribeJustifications` / `grandpa_unsubscribeJustifications`;
- `grandpa_proveFinality`.

No signing, transaction submission, governance, keystore, validator-authoring or administrative method is added.

The node's existing RPC exposure policy still controls where these methods are reachable. A read-only verifier endpoint should be placed behind the approved RPC listener/access policy; subscription and proof generation should be monitored/rate-limited as ordinary RPC resource use.

## 6. Required verification before merging upstream

1. `cargo fmt --all -- --check` in `partnerchain/`.
2. `cargo check -p materios-node --locked`.
3. `cargo test -p materios-node --locked` (or the repository's documented node test target if the package has no direct unit-test target).
4. Start an isolated local Preprod-compatible node with GRANDPA enabled and verify:
   - `grandpa_roundState` returns the live voter state after voter initialization;
   - `grandpa_subscribeJustifications` can subscribe and receives a real FRNK justification when one is produced;
   - `grandpa_proveFinality(B)` returns a non-null SCALE `FinalityProof` for a selected finalized block in the retained authority-set history, or returns the SDK's documented `None` / error when the proof is unavailable;
   - the decoded outer proof's descendant target and `unknown_headers` are accepted by IMMORTAL's existing independent verifier.
5. Verify the node's existing RPC listener policy; do not broaden external listener exposure as part of this patch.

A successful endpoint response is only raw evidence transport. IMMORTAL must still authenticate the justification, ancestry and authority-set provenance. A RPC-returned authority snapshot must not be trusted merely because this module served it.

## 7. Explicit non-claims and remaining dependencies

- This patch does not change Materios consensus or runtime logic.
- It does not authenticate the genesis authority set or the historical authority-set transition chain.
- It does not prove that Materios' historical state database is retained.
- It does not implement B3-B storage proofs and does not resolve Materios Issue #174.
- `grandpa_proveFinality` may return `None` or fail when the local backend lacks the necessary justification or authority-set history. Enabling the RPC does not create missing historical material.
- It does not resolve PRE-RICH's round → checkpoint → anchor semantic binding.

## 8. Repository access / application status

The inspected GitHub repository metadata reports the connected account's Materios permissions as `pull: true`, `push: false`, `maintain: false`, `admin: false`. Consequently this handoff is committed in the IMMORTAL coordination PR, but it has **not** been applied, branched or opened as a PR in `Flux-Point-Labs/materios`.

No Materios source file, branch, CI run, node process, public RPC configuration or deployment was changed by this task.
