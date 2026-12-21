# Agent B — M1-A Whole-UTxO live process provenance qualification

**Date:** 2026-12-21  
**Branch:** `work/immortal-green-closure`  
**Exact tested HEAD:** `9957adacd52fc677a4759b46f6aa3ca3ffd124c8`  
**Classification:** LIVE PRIVATE-DEVNET EVIDENCE RECORD — BOUNDED; NON-NORMATIVE; NO SOURCE-AUTHORITY PROMOTION  
**Scope:** record the completed dual-Ogmios / dual-Kupo Whole-UTxO bootstrap together with runtime Ogmios-to-Cardano process/socket provenance.

## 1. Result

**M1-A private-devnet Whole-UTxO bootstrap and process/socket provenance: PASS.**

GitHub Actions run [#34](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50710395135) completed successfully on the exact tested HEAD above. The live integration job and final evidence-checksum step succeeded.

Evidence artifact:

- Name: `m1-a-private-devnet-live-34`
- Artifact ID: `17400410986`
- Artifact archive SHA-256: `3c893eb3241cb96dc9e571270ef71ebf66fc1c7d39016394f979cd17bc3d0626`
- Run link: https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50710395135

The M1-A Node test command reports **109 tests, 109 pass, 0 fail, 0 skipped**. The artifact contains 29 evidence files; every entry in `SHA256SUMS.txt` was independently recalculated and matched.

## 2. Live runtime provenance

Private network identity: `cardano-private-testnet-magic-4242`.

Pinned runtime profile:

- cardano-node 11.0.1
- Ogmios 7.0.0
- Kupo 2.12.0
- Node.js 22.24.0

The provenance collector established the following process/listener/socket bindings from the runner's live process table and listener table:

| Replica | Cardano PID | Ogmios PID | Listener PID | Ogmios endpoint | Node socket |
|---|---:|---:|---:|---|---|
| A | 2617 | 2664 | 2664 | 127.0.0.1:1337 | node1/sock |
| B | 2616 | 2665 | 2665 | 127.0.0.1:1338 | node2/sock |

Both Cardano node processes are distinct. For each replica, the observed listener PID equals the configured Ogmios process PID; the Ogmios command line names the corresponding Cardano node socket and common node configuration; and the observed Cardano node process is uniquely associated with that socket.

Fingerprint evidence:

| Object | SHA-256 |
|---|---|
| cardano-node executable | `8ba95b65c2905e0049057a76e1b99e4ad5456e8c834346a8ff08dc4ba7e67eba` |
| Ogmios executable | `73881dc5f9a6ad2831381c449c87b8620fb39f81f4c085e3a32965b925d9af57` |
| shared Ogmios/Cardano node configuration | `826857c294bef293610c6a7adc50c50899cdcd8353af66f522b0e3c4593e6d08` |

Seven genesis/configuration-tree files were fingerprinted in the evidence report. The full values and relative paths are preserved in `node-process-provenance.json`.

Provenance result:

- `status: PASS`
- `code: NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED`
- `processBinding: VERIFIED_WITHIN_SAME_RUNNER_KERNEL`

The path-resolution correction in commit `d332742d1f0d0523b6de8b4874feb7ff974db123` now resolves relative process socket arguments and filesystem symlinks before comparing them to the runner's canonical socket path. The workflow path filters were extended in commit `aedeabe25370e8da24d7a18864724c1e8dd8694c`; the regression-trigger commit is `9957adacd52fc677a4759b46f6aa3ca3ffd124c8`.

## 3. Whole-UTxO live bootstrap result

The two independent Ogmios sessions acquired the same ChainSync-qualified point and each issued the unfiltered request:

```json
{
  "method": "queryLedgerState/utxo",
  "params": {}
}
```

Exact point:

- Slot: `71`
- Block number: `2`
- Block hash: `24a323e2cef7adcbb8300647bcbae5573b74f13a22c157f78a9d5d0934c2fb7c`

Whole-UTxO results:

| Check | Result |
|---|---|
| Node A response rows | 9 |
| Node B response rows | 9 |
| Target M1TEST UTxOs | 1 per node |
| Target M1TEST quantity | 100 per node |
| Canonical Whole-UTxO response digest | Identical |
| PRE-index digest | Identical |
| Kupo A vs corresponding target-asset index | PASS |
| Kupo B vs corresponding target-asset index | PASS |
| Replica exact-point comparison | PASS |

Canonical Whole-UTxO response digest (canonical decoded set, not raw WebSocket bytes):

`8e101801b7f0ffd69ce2ddb22fda21e20e881f8a5bfdfec5adea721ab88f743c`

Target-asset PRE index digest (also the exact-point WAL/Kupo digest):

`344897925076277dd548c0c65f620c29ecdd4de7a167ac84fb4d80726276a221`

Target-asset Merkle-sum root:

`01a88c96929e05e43d7b72053fc516fb69dea23de26c0bbe6e9e3e43b7808fbe`

Both Kupo checks returned `KUPO_SNAPSHOT_EXACT_MATCH` at the same slot, block number and hash.

## 4. Correct qualification boundary

This run establishes a stronger operational provenance statement than run #28:

1. two live Cardano node processes were observed;
2. two live Ogmios processes were observed;
3. each Ogmios listener was mapped to its exact process PID;
4. each Ogmios process was mapped by its command line to its expected Cardano node socket and configuration;
5. the associated binaries, configuration and genesis files were fingerprinted;
6. both fixed-point Whole-UTxO responses agreed and each derived target-asset index matched its respective Kupo result.

It does **not** establish external node identity, host/operator independence, adversarial-kernel resistance, or a cryptographic proof that a remote query response is complete. Both Cardano nodes, Ogmios processes and Kupo processes were run under one ephemeral GitHub-hosted runner, one kernel, one operator and one private genesis environment. A process listing and local listener table are operational evidence within that trust boundary, not remote attestation.

The Whole-UTxO digest is calculated over canonical decoded JSON. Original raw WebSocket response bytes are not retained (`rawWireBytesAvailable: false`). Kupo parity in this run validates the filtered M1TEST asset index; it is not an independent full-set Kupo comparison.

The report therefore correctly retains:

- `authority: NOT_ESTABLISHED`
- `runnerHostIndependence: NOT_ESTABLISHED`
- `operatorIndependence: NOT_ESTABLISHED`
- `productionCompletenessClaim: false)
- manifest qualification: `CANDIDATE_ONLY_NO_SOURCE_COMPLETENESS_PROOF`

No existing M1-A gate needs to be reopened. This adds a stronger evidence layer above the already passing chain-sync/WAL/Kupo and Whole-UTxO private-devnet results.

## 5. Next gate — independent source authority and state re-derivation

The next gate must use a genuinely independent host and node operator. Repeating two node processes on the same runner does not increase host independence.

### 5.1 Network identity and trust anchor

For a real Cardano network (Preprod/Mainnet), establish network identity using an independently pinned network profile and verify the Mithril certificate chain from an out-of-band pinned Mithril genesis verification key. Record the network label, magic, applicable genesis/configuration fingerprints, Mithril network/distribution, genesis verification key fingerprint, certificate hash, signed message and certified point.

Do not take the genesis verification key or network identity only from the same aggregator that supplies the data being verified.

### 5.2 What Mithril can and cannot authenticate here

Mithril's Cardano node database certification is useful to bootstrap an independently operated node. Its documented message commits to hashes of immutable files, but **does not sign the last immutable file, the ledger state or the volatile database**. The client verifies membership of the downloaded immutable files against a Merkle root signed by a valid Mithril certificate. See the official [Cardano node database certification documentation](https://mithril.network/doc/mithril/advanced/mithril-certification/cardano-node-database/).

Mithril's Cardano blocks-and-transactions certification provides membership proofs for identified block and transaction records, including block hash/number/slot and transaction hash/context, and allows the client to evaluate depth from the certified tip. It is not a direct proof of a complete current UTxO set or of non-membership in that set. See the official [Cardano blocks and transactions documentation](https://mithril.network/doc/mithril/advanced/mithril-certification/cardano-blocks-and-transactions/).

Therefore, a Mithril certificate alone must not be used to upgrade `queryLedgerState/utxo` into a cryptographic proof of complete UTxO state.

### 5.3 Proposed independent state reconstruction

1. Provision a separate host and independently controlled operator environment.
2. Fetch a Cardano database snapshot and its certificate material from an untrusted source.
3. Verify the complete certificate chain to the separately pinned Mithril genesis verification key using the official Mithril client or an independently validated compatible verifier.
4. Restore the certified immutable database state.
5. Let the independent Cardano node validate and apply the remaining chain data through the agreed final point; the last immutable/ledger-state/volatile boundary must be handled explicitly.
6. Establish the exact same network and block point independently.
7. Query the whole UTxO state on that independent node, preserve response/transport evidence, canonicalize with the pinned schema and compute a full response-set digest.
8. Compare the independent reference state to the candidate Ogmios responses and target-asset indexes. Any omitted row, duplicate TxIn, quantity mismatch, network mismatch, fork mismatch or point mismatch fails closed.

A successful independent full-node reconstruction is an independent computational reference grounded in Cardano consensus and a verified bootstrap checkpoint. It is **not** a succinct cryptographic non-membership proof for every absent UTxO. The final report must retain this distinction.

### 5.4 Acceptance conditions

The new gate may pass only when evidence demonstrates:

- separate host and operator identities, with a documented method of verification;
- a trust anchor pinned independently of the data-serving aggregator;
- valid Mithril certificate-chain verification for the selected network and snapshot;
- restored node catch-up and explicit handling of data beyond the certified immutable range;
- exact common network and chain point across independent sources;
- full response-set comparison, not only an asset-filtered projection;
- a deliberately omitted UTxO, truncated response, duplicate TxIn, malformed quantity, wrong network, wrong snapshot, broken certificate chain and stale/forked point each produce FAIL;
- source artifact hashes and report SHA-256 checksums are reproducible.

Until these conditions pass, source authority remains `NOT_ESTABLISHED`.

## 6. Non-effects

- No production PRE policy, asset eligibility or credential mapping was selected.
- No governance, EEV, Issue, Beacon, Aiken/Plutus validator, V3 or Reveal semantics were changed.
- No 500× multiplier, economic constant, payout rule or ledger validator was modified.
- No Preprod/Mainnet wallet, signing key, transaction or state mutation was used by run #34.
- No production bootstrap source is authorized by this evidence record.


## 7. Final hardening rerun — run #36

After the first successful qualification in run #34, the process-path resolver was centralized and a regression test was added for a relative socket argument traversing a symlinked directory. The same canonical resolver is now applied to Cardano node and Ogmios process paths, including Ogmios `--node-socket` and `--node-config` relative to the process's actual working directory.

The exact revised source was exercised by [M1-A run #36](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50710846875):

- Tested HEAD: `bde34661aa9d2a5e6f154b1c1ffa0b233dc89004`
- Run conclusion: `success`
- Test suite: **110 passed, 0 failed, 0 skipped**
- Evidence files: **29/29 SHA-256 checks passed**
- Artifact: `m1-a-private-devnet-live-36`
- Artifact ID: `17399829666`
- Artifact archive SHA-256: `14d299cf7ed01c81ae4f73d1354111235bb4dd418e77f1c1ec99440622370274`

The new run again passed `NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED` and `WHOLE_UTXO_DUAL_NODE_AND_KUPO_EXACT_MATCH`.

Run #36's fixed point was slot `46`, block `2`, hash `4500adf038db4a5f311d409c6bb0a8d1873d53b186def477849b48b968a047a7`. It returned 9 Whole-UTxO rows per node and 100 M1TEST units in one matching output.

- Whole-UTxO response-set digest: `22010a8549056eff8dd104f8e204c527a69454de9415f79548fad89b09f9a257`
- Target-asset PRE index digest: `221b9140c8e0c157a7044e9c3cd3708a787e9545e8ab003163b517c3066e3cf4`
- Target-asset Merkle-sum root: `c02882d8b8754b7d140a6f3a40e5650dcc63bd079f42f59876ed691e941da73b`

Run #36 process bindings:

| Replica | Cardano PID | Ogmios PID | Listener PID |
|---|---:|---:|---:|
| A | 2428 | 2484 | 2484 |
| B | 2431 | 2485 | 2485 |

The process/configuration fingerprints remained stable across this run: Cardano node binary `8ba95b65c2905e0049057a76e1b99e4ad5456e8c834346a8ff08dc4ba7e67eba`, Ogmios binary `73881dc5f9a6ad2831381c449c87b8620fb39f81f4c085e3a32965b925d9af57`, and node configuration `826857c294bef293610c6a7adc50c50899cdcd8353af66f522b0e3c4593e6d08`.

**Current M1-A disposition:** PASS on run #36 / HEAD `bde34661`. Run #34 remains historical evidence; run #36 is the latest full live qualification after the symlink regression test and resolver refactor. The trust boundary is unchanged: `authority: NOT_ESTABLISHED`, `runnerHostIndependence: NOT_ESTABLISHED`, and `productionCompletenessClaim: false`.
