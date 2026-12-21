# Agent B — M1-B Mithril Preprod bootstrap trust probe

**Date:** 2026-12-21  
**Branch:** `work/immortal-green-closure`  
**Latest successful Mithril probe HEAD:** `92a07501174162ca000a3404c90abb2b1100868c`  
**Classification:** LIVE EXTERNAL-NETWORK CRYPTOGRAPHIC BOOTSTRAP PROBE — BOUNDED; NON-NORMATIVE; NO SOURCE-AUTHORITY PROMOTION  
**Scope:** verify the release-preprod Mithril certificate chain against a repository-pinned Genesis Verification Key and download/verify one immutable file from a real Cardano DB snapshot, while explicitly excluding ancillary data and any claim of full ledger-state completeness.

## 1. Result

**M1-B private-ledger fixture: PASS.**  
**M1-B Mithril Preprod trust probe: PASS, bounded to one certified immutable file.**  
**Independent host/operator source authority: NOT ESTABLISHED.**

This is a meaningful second layer beyond the private magic-4242 devnet:

- the real-ledger M1-B address/split/script/burn fixture passed on run [#4](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50718480348);
- the official Mithril client independently verified a Preprod certificate chain from the pinned release-preprod Genesis Verification Key and verified one immutable range on run [#7](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50719479878).

The Mithril run is **not** a full Cardano DB restore and does **not** qualify the Whole-UTxO source as authoritative. Both run types are currently CI evidence; no separate production node/operator was provisioned by this work.

## 2. M1-B real-ledger fixture — run #4

Run: https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50718480348  
Artifact: `m1-b-private-devnet-adversarial-4`  
Artifact ID: `17402229882`  
Artifact ZIP SHA-256: `12cd0905daa59ce626afb62f05556e4fe05f75d0219e0e2d67a7268a0b2d7ce9`

The isolated Cardano ledger fixture demonstrated:

| Live-ledger condition | Observed result |
|---|---|
| Source address | 20 M1TEST |
| Holder A | 35 M1TEST across two UTxOs (15 + 20) |
| Holder B | 35 M1TEST |
| Script-controlled address | 10 M1TEST |
| Total before burn | 100 M1TEST across four payment addresses |
| Holder A / B stake credential | Shared |
| Holder A / B payment credentials | Distinct |
| Burn | 5 M1TEST |
| Total after burn | 95 M1TEST, independently observed by both nodes |

This qualifies address splitting, payment/stake credential distinction, script-address output representation and a real native-asset burn in the private devnet. It does not cover an independent host, competing live forks, deep rollback recovery or Mithril source authority. The two Cardano nodes remained on one ephemeral runner.

## 3. Mithril release-preprod trust probe — run #7

Run: https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/50719479878  
Run conclusion: `success`  
Tested HEAD: `92a07501174162ca000a3404c90abb2b1100868c`  
Artifact: `m1-b-mithril-preprod-bootstrap-probe-7`  
Artifact ID: `17404022194`  
Artifact ZIP SHA-256: `d5572e24d380df98eda1785938cc596233168ae916f3828d55aea5cb78b9fbf1`

The complete artifact was downloaded and independently checked:

- 15/15 SHA-256 manifest entries matched;
- the report JSON's SHA-256 matched the report file included in the archive;
- all five downloaded payload file sizes and SHA-256 values matched the report;
- no ancillary payload was included.

### 3.1 Pinned Mithril profile

| Field | Verified value |
|---|---|
| Mithril distribution | `2650.0` |
| Mithril client CLI | `0.14.5+bf2724d` |
| Client Debian package SHA-256 | `d2235cfcb7fa349ded7f33fafa26edf21b3ef735e7f359d87da63e8633424133` |
| Mithril network | `release-preprod` |
| Cardano network | `preprod` |
| Cardano network magic | `1` |
| Aggregator | `https://aggregator.release-preprod.api.mithril.network/aggregator` |
| Pinned Genesis Verification Key SHA-256 | `90da9b6ce771e659b7e3386205a33a4f322cf89d0cb2e00d0a4870a78dcb88df` |

The Genesis Verification Key bytes are preserved at `audit/cardano-integration/mithril-release-preprod-genesis.vkey`. The probe checks the exact raw UTF-8 bytes against the fixed digest before calling the official client. The key was cross-checked against the published release-preprod network configuration. For any later production authorization, the trust anchor must additionally be obtained and pinned out-of-band from the repository under review; a key and verifier that are both changeable in one repository are not an independent production trust anchor.

### 3.2 Selected certified Cardano DB snapshot

| Field | Value |
|---|---|
| Snapshot digest | `fd5be7bce859a0b73a23200dfc7e849346cff7d2d4dac8bceb3de5903cdd85df` |
| Merkle root | `870b16061066809ac7231b574890d81210c2d7f895ec392dcd1a17f8729c6012` |
| Certificate hash | `8686db792acaf236df6add2b84bce4e3d4a99c8bd4edc6087ac442e3d0f97879` |
| Epoch | `332` |
| Beacon immutable file number | `6577` |
| Cardano node version | `11.2.4` |
| Uncompressed DB size | `22,367,129,434` bytes |
| Immutable average uncompressed size | `3,230,675` bytes |
| Ancillary uncompressed size excluded | `1,118,973,456` bytes |
| Snapshot created at | `2026-12-21T00:51:24.719523194Z` |

The probe asked the official client to download only immutable file `6576`, one file before the snapshot's latest immutable number:

```bash
mithril-client --run-mode release cardano-db download \
  --backend v2 \
  --download-dir <evidence-directory> \
  --start 6576 \
  --end 6576 \
  fd5be7bce859a0b73a23200dfc7e849346cff7d2d4dac8bceb3de5903cdd85df
```

The client output stated that the snapshot archives were successfully unpacked and that the immutable files had been successfully verified with Mithril. The probe did not pass `--include-ancillary`.

### 3.3 Downloaded and verified payload

Total payload bytes: **7,616,013**.

| File | Bytes | SHA-256 |
|---|---:|---|
| `db/clean` | 0 | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `db/immutable/06576.chunk` | 7,473,211 | `29d69adb5e0076c7d48632867e3c0855e59172a58716b424a1ec30fdf0c0cc41` |
| `db/immutable/06576.primary` | 86,409 | `e804470029722a563135b2cba565e08d9d4b214e134bc3e3ee5d187cc5619aad` |
| `db/immutable/06576.secondary` | 56,392 | `ac576155270262471aab7a00c0bfe56a78a2fb385a4b52207edf277d6f3c14ce` |
| `db/protocolMagicId` | 1 | `6b86b273ff34fce19d6b804eff5a3f5747ada4eaa22f1d49c01e52ddb7875b4b` |

The raw downloaded files are preserved under `verified-immutable/` in the run #7 evidence artifact. Their independent local SHA-256 values match both the report and the artifact manifest.

## 4. Correct trust boundary

The probe establishes:

1. the selected network profile was release-preprod / Cardano Preprod magic 1;
2. the client binary was the pinned Mithril release and its Debian package digest matched;
3. the client used the release-preprod Genesis Verification Key whose bytes matched the repository pin;
4. the official client accepted the certificate chain and downloaded immutable file 6576 as a verified Mithril artifact;
5. the downloaded immutable bytes and the report are reproducibly hashed.

The probe does **not** establish:

- a full Cardano DB restoration;
- the validity of the snapshot's latest immutable file 6577 from the core certificate;
- the ledger state or volatile database state;
- a current canonical UTxO set;
- complete Whole-UTxO response coverage or non-membership of any omitted UTxO;
- identity/independence of the aggregator's host or operator;
- independent host/operator control for the reconstructed Cardano node;
- production bootstrap source authority.

The report therefore deliberately records:

- `sourceAuthority: NOT_ESTABLISHED`
- `fullDatabaseRestored: false`
- `ledgerStateReconstructed: false`
- `volatileStateReconstructed: false`
- `lastImmutableFileInCoreCertificate: false`
- `ancillaryFilesIncluded: false`
- `ancillaryIncludesLedgerStateAndLastImmutable: true`
- `fullUtxoCompleteness: NOT_ESTABLISHED`
- `hostOperatorIndependence: NOT_ESTABLISHED`
- `productionBootstrapQualified: false`

This distinction is material. Mithril's standard Cardano DB certification signs the committed immutable-file set, not the last immutable file, ledger state or volatile database state. The omitted ancillary package contains a ledger-state snapshot and the latest immutable file, but is outside the core immutable-file certificate boundary. A certificate for the immutable range must not be described as a certificate for the entire live ledger state.

## 5. Next gate — independent full-node reconstruction

The next experiment must run on a host and under an operator that are genuinely independent of the current GitHub Actions runner and of the operator controlling the candidate source. Do not simulate independence by starting additional processes or containers on one host.

### 5.1 Host and runtime prerequisites

The selected snapshot requires Cardano node `11.2.4` or later. The official 11.2.4 release notes state 300 GB of free storage as a minimum, 350 GB recommended, 24 GB RAM for the InMemory backend, and 8 GB for the OnDisk backend (the release note still marks the latter requirement as pending confirmation). The snapshot itself is approximately 22.37 GB uncompressed; that is not the final restored-node disk requirement.

Before provisioning, the operator must record:

- host provider or physical host identity;
- host/VM identifier and region;
- OS image, kernel and disk layout;
- effective RAM and free disk space;
- Cardano node executable SHA-256 and exact `cardano-node --version`;
- network profile/configuration and hashes;
- node operator identity and independent control-plane account;
- firewall/P2P topology, peer identities/addresses and established connections.

No cloud provider or paid instance has been chosen by this record. The full restore is not run on the ordinary CI runner.

### 5.2 Bootstrap and ledger reconstruction procedure

1. Obtain the release-preprod Genesis Verification Key out-of-band from the official Mithril release-preprod network configuration. Compare its bytes to the separately approved digest; do not download a replacement key from the aggregator being verified.
2. Use the official Mithril client pinned to the same distribution/client version to obtain the chosen Cardano DB snapshot and verify its certificate chain against the independently pinned key.
3. Download the **complete core certified immutable range** only. Do not use ancillary files as a substitute for ledger consensus. Keep the final immutable and ledger-state/volatile boundary explicit in the evidence.
4. Preserve the snapshot metadata, certificate chain, downloaded immutable files, per-file verification information, SHA-256 manifest, client logs and exact software versions.
5. Restore the certified immutable files on the independent host using the pinned Cardano node 11.2.4 network configuration.
6. Start the node without ancillary. Permit Cardano node to reconstruct its ledger state and validate/replay blocks beyond the certified immutable range using its own consensus and independently configured Preprod peers. Do not copy the candidate source's ledger state or use the candidate service's unverified current UTxO list to construct the independent state.
7. Record the node's catch-up to a stable, exact Preprod point: network magic, slot, block number and block hash. Independently confirm the point and the node's P2P connectivity. A peer declaration alone is not proof of a live connection.
8. At that exact point, query the independent node's complete Whole-UTxO set using a node-local LedgerState query (or an Ogmios instance bound only to that node). Preserve raw transport bytes, response length, row count, pagination/framing information, canonicalization version and digest.
9. Query the candidate source at the **same exact point**. Compare the complete response sets, not merely the PRE-filtered projection. Reject missing/extra rows, duplicate TxIns, malformed output values, point/network differences, stale forks and any response truncation.
10. Build the target-asset PRE index independently from each complete set and compare both to exact-point Kupo where available. Run deliberate omitted-row, duplicated-row, truncated-response, false-quantity, wrong-network, wrong-point and forked-point twins; each must fail closed.

A full-node reconstruction supplies an independent computational reference grounded in Cardano consensus and a verified bootstrap checkpoint. It is not a succinct cryptographic non-membership proof for every absent UTxO. The final report must retain that limitation even after the host/operator comparison passes.

### 5.3 Acceptance conditions

The new gate may pass only if:

- host and operator independence are evidenced, not asserted;
- the Mithril Genesis Verification Key is pinned outside the repo under review;
- official Mithril client certificate-chain verification passes for the selected snapshot;
- all core certified immutable files used by the restore are verified;
- ancillary files remain excluded;
- the independent Cardano node fully reconstructs its ledger state and catches up to the exact agreed point;
- the candidate and independent Whole-UTxO responses are captured at the exact same network and point;
- raw response evidence and complete-set digests are retained;
- all omission, duplicate, truncation, false-value, wrong-point and fork mutations fail closed;
- checksums and runtime versions are reproducible.

Until these conditions pass, source authority remains `NOT_ESTABLISHED`.

## 6. Non-effects

- No Preprod/Mainnet wallet, signing key, transaction or state mutation was used.
- The Mithril probe was read-only against release-preprod metadata and immutable artifacts.
- No production PRE policy, asset eligibility or credential mapping was selected.
- No governance, EEV, Issue, Beacon, Aiken/Plutus validator, V3 or Reveal semantics were changed.
- No economic constant, payout rule or 500× multiplier was changed.
- M1-A's previously passed private-devnet gates were not reopened or weakened.
