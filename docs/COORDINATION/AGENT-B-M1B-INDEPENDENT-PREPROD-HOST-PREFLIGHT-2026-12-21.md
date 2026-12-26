# Agent B — M1-B independent Preprod host preflight

**Date:** 2026-12-21  
**Branch:** `agent-b/m1b-preflight-package-provenance-2026-12-22`  
**Pull request:** [Immortal-Protocol #60](https://github.com/LiberoNuvola/Immortal-Protocol/pull/60)  
**Classification:** HOST CAPACITY + EXTERNAL ATTESTATION PRESENCE CHECK; NOT A RESTORE; NOT SOURCE AUTHORITY  
**Status before execution on a qualifying external host:** `NOT_RUN`

## 1. Purpose and strict boundary

M1-A Whole-UTxO/process provenance, the M1-B private-ledger adversarial fixture, and the Mithril Preprod partial-immutable probe remain passed at their previously recorded scope. The next missing experiment is an independent Cardano node reconstruction and exact-point Whole-UTxO comparison.

This addition prepares that experiment without pretending that an independent host exists. It introduces:

- a local, deterministic Linux host preflight with contract tests;
- a pull-request contract-test job on a GitHub-hosted runner, plus a separate manual `workflow_dispatch` host-preflight job restricted to a dedicated self-hosted runner label;
- a private host/operator attestation file whose original values are never uploaded to this public repository's Actions artifact;
- a public evidence report containing measurements and SHA-256 commitments, not raw host IDs, operator IDs, provider references, or file paths.

A successful preflight means only that measured host prerequisites and required evidence files are present. It does **not** prove independence, restore a Cardano database, reconstruct ledger state, query Whole-UTxO, or authorize `sourceAuthority`.

## 2. Prerequisites enforced

| Requirement | Gate |
|---|---|
| OS / architecture | Linux x86_64 |
| Process identity | Dedicated non-root user |
| CPU | At least 2 logical cores; at least 1.6 GHz where the OS reports a reliable frequency |
| RAM | At least 24,000,000,000 bytes |
| Free storage | At least 300,000,000,000 bytes on the filesystem backing the restore directory; 350,000,000,000 bytes recommended. The preflight does not verify a distinct mount/device. |
| Restore filesystem access | The runner user must be able to create and remove a private temporary file on the exact restore filesystem |
| Cardano node | `cardano-node` >= `11.2.4` |
| Mithril client | Exact CLI version token `0.14.5+bf2724d`; installed Debian package metadata must match the pinned `.deb`; `dpkg-query` must attribute the resolved executable to that package; installed executable bytes must match the executable extracted from that `.deb` |
| Mithril Genesis Verification Key | Exact approved SHA-256, loaded from a path outside the repository checkout |
| Out-of-band digest | Separately supplied at workflow dispatch and equal to the approved digest |
| Host attestation | JSON outside checkout, owned by runner user, mode `0600` |
| Independence assertions | Distinct candidate/independent host IDs, distinct node/source operator IDs, and a third-party attester distinct from both |
| Evidence references | HTTPS control-plane ownership, operator-separation and official key-source references |
| Runtime boundary | Direct host execution; known container markers cause a block |

The Cardano Node 11.2.4 technical specification lists 24 GB RAM for the InMemory backend, 8 GB for OnDisk (explicitly marked pending confirmation), and 300 GB free storage with 350 GB recommended. The preflight deliberately keeps the 24 GB floor for both backends until the lower OnDisk requirement is confirmed. See the [Cardano Node 11.2.4 release specification](https://github.com/IntersectMBO/cardano-node/releases/tag/11.2.4).

Mithril documents that the core Cardano DB certificate covers immutable files, while the last immutable file, ledger state and volatile data are not part of that signed set. See [Mithril Cardano node database certification](https://mithril.network/doc/mithril/advanced/mithril-certification/cardano-node-database/).

If the OS cannot report CPU frequency reliably, or a dynamic-clock sample is below 1.6 GHz, the preflight records `MANUAL_EVIDENCE_REQUIRED`; it does not mistake an instantaneous sample for the CPU's rated/base specification. This still requires independent reviewer acceptance before the restore gate can proceed. The workflow is also restricted to a dedicated self-hosted runner and the script blocks known container markers, but neither a runner label nor a container heuristic proves host independence.

## 3. Host-side private evidence files

Prepare these files on the independent Linux host **before** dispatching the workflow:

1. `M1B_RESTORE_ROOT`: an existing, real directory on the intended restore filesystem, outside the checkout. The runner user must be able to create files there. Before reporting capacity, the preflight creates and removes a small private write probe on this exact backing filesystem. This does not prove that the directory is on a distinct or owner-approved device; that policy remains an explicit owner decision. Do not place the node database under the Git working tree.
2. `M1B_MITHRIL_CLIENT_DEB_PATH`: the official `mithril-client-cli_0.14.5+bf2724d-1_amd64.deb` retained outside the checkout. Its file hash must match the separately supplied out-of-band digest.
3. `M1B_MITHRIL_VKEY_PATH`: the release-preprod Genesis Verification Key obtained independently from the official Mithril network configuration, outside the checkout. The file itself must not be group/world writable.
4. `M1B_HOST_ATTESTATION_PATH`: a JSON file outside the checkout, owned by the runner user and chmod `0600`.

The independent operator must obtain the key and its approved digest out-of-band. The digest already recorded for this bounded probe is the SHA-256 of the **original file bytes**, without trimming, newline normalization, decoding/re-encoding or other transformation:

`90da9b6ce771e659b7e3386205a33a4f322cf89d0cb2e00d0a4870a78dcb88df`

The pinned raw Genesis VKey bytes were rechecked against the official Mithril source file `mithril-infra/configuration/release-preprod/genesis.vkey` at commit `bf2724d8e4f000b01814c84dbceb0ab25dca714c`. The source blob is 236 bytes, has Git blob SHA-1 `575154ce7017140460115e6d6abb0a6f9c422a93`, and its unmodified byte sequence has SHA-256 `90da9b6ce771e659b7e3386205a33a4f322cf89d0cb2e00d0a4870a78dcb88df` (the existing pin). The official file has no trailing newline; adding one or changing any byte must fail the raw digest check. See [the pinned official source file](https://github.com/IntersectMBO/mithril/blob/bf2724d8e4f000b01814c84dbceb0ab25dca714c/mithril-infra/configuration/release-preprod/genesis.vkey).

The workflow also requires the pinned Mithril `.deb` hash (`d2235cfcb7fa349ded7f33fafa26edf21b3ef735e7f359d87da63e8633424133`) to be supplied separately from the independently approved package record. The retained `.deb` must match the pinned and separately supplied package digest. The raw Genesis VKey file bytes must match the same approved raw-byte digest. A repository-contained key, package, digest and verifier alone are not independent trust anchors.

### 3.1 Installed Mithril executable provenance

The preflight reads the source `.deb` once and validates its SHA-256 against both the pinned release digest and the independently supplied out-of-band digest **before** invoking Debian package tools. It then writes those exact bytes into a fresh private temporary directory (`mkdtemp`, mode `0700`) as an exclusively created (`wx`) file with mode `0600`, and re-hashes that snapshot. All `dpkg-deb` metadata inspection and extraction operate on this same verified snapshot; the mutable external pathname is never reopened for package inspection. The snapshot directory is removed in a `finally` block. This closes the pathname time-of-check/time-of-use gap between digest validation and package-tool reads; it does not establish host independence or source authority. It then uses Debian package tooling on the host:

1. `dpkg-deb` reads the verified private snapshot's `Package`, `Version`, and `Architecture` control fields.
2. `dpkg-query` requires the same package name to be installed with status `install ok installed`, and exact matching version and architecture. The package architecture must be `amd64`.
3. `dpkg-query --search` must report that package as the owner of the resolved executable selected through `PATH` (or `MITHRIL_CLIENT_BIN`).
4. `dpkg-deb --extract` extracts the same verified private snapshot into a fresh temporary directory. The resolved installed executable must match the extracted package executable byte-for-byte by SHA-256. Both temporary directories are removed in `finally` blocks.
5. Only after package ownership and payload equality pass does the preflight execute the selected `mithril-client --version` command. The CLI version token must exactly equal `0.14.5+bf2724d`; suffix lookalikes are rejected.

This closes the previous gap where a matching `.deb` could sit beside an unrelated or replaced executable. It establishes binary identity with the retained package, not host independence, package-manager history, dependency provenance, or source authority. `dpkg-deb` and `dpkg-query` must be available on the host.

### 3.2 Attestation freshness and restore-volume identity — owner decisions required

The current preflight can parse `issuedAt`, measure free capacity on the filesystem backing `M1B_RESTORE_ROOT`, and prove that the runner identity can create and remove a private write probe there. It does **not** establish that the attestation is fresh and does **not** identify or qualify a distinct restore mount/device.

Until the owner ratifies a maximum attestation age and an allowed future clock skew, the report must include `attestation_freshness_policy: OWNER_POLICY_REQUIRED` and `attestationFreshness: NOT_ESTABLISHED`. No TTL or skew value is inferred by Agent B.

Until the owner decides whether “dedicated restore filesystem” means a separately approved mount/device or simply the actual backing filesystem with sufficient capacity, the report must include `restore_volume_identity_policy: OWNER_POLICY_REQUIRED` and `restoreFilesystemIdentity: NOT_CHECKED`. No mount UUID, device path or provider-specific identity is invented.

These are explicit qualification gaps, not successful checks. A host-capacity preflight PASS must not be described as proof of freshness or dedicated-volume identity.

### 3.3 Attestation schema

The private JSON file must use this schema. Replace every illustrative value with the evidence-backed value; do not invent or infer provider, host, operator, or account identities.

```json
{
  "schema": "immortal-m1-b-independent-host-attestation-v1",
  "hostId": "<independent host or VM identity>",
  "providerOrPhysicalHost": "<provider account or physical host custody record>",
  "regionOrSite": "<region or physical site>",
  "osImage": "<Linux image and version>",
  "nodeOperatorId": "<operator controlling this independent node>",
  "candidateSourceHostId": "<host identity of the candidate Whole-UTxO source>",
  "candidateSourceOperatorId": "<operator controlling the candidate source>",
  "controlPlaneOwnershipEvidenceRef": "https://<verifiable-provider-control-plane-evidence>",
  "operatorSeparationEvidenceRef": "https://<verifiable-independent-operator-evidence>",
  "genesisVerificationKeySourceRef": "https://<official-mithril-release-preprod-network-configuration>",
  "attestedBy": "<independent third-party reviewer identity>",
  "issuedAt": "2026-12-21T00:00:00Z"
}
```

The attestation requires:

- independent host ID different from the candidate-source host ID;
- independent node operator different from the candidate-source operator;
- a third-party attester different from both operators;
- verifiable references for control-plane ownership and operator separation.

The script emits only one SHA-256 commitment for the entire attestation plus boolean consistency outcomes; it does not emit separate hashes of host/operator/provider/region identifiers or evidence-reference URLs. This avoids publishing fieldwise hashes that could support correlation or dictionary attacks. Keep the original JSON and all source records in private evidence storage for authorized human review. The aggregate SHA-256 commitment proves byte identity only, not the truth of the claims.

Set mode `0600` on the attestation file. Do not add it, the external Genesis Verification Key, provider credentials, node keys, payment keys, wallet seeds, or database files to Git.

## 4. Runner setup and manual invocation

The pull-request event runs only the pure contract test suite on a GitHub-hosted runner. Its job has no access to the independent host, private attestation files, or restore filesystem. The independent-host job remains guarded by both `workflow_dispatch` and `github.ref == 'refs/heads/main'`; it is skipped on pull requests. This lets reviewers obtain test evidence before merging without exposing the independent host to topic-branch code.

The workflow supplies job-scoped controls, but these do not establish host-wide runner isolation:

- The six sensitive host paths and out-of-band digests are **GitHub Environment secrets**, not `workflow_dispatch` inputs. They are therefore absent from the dispatch event payload. The workflow dispatch surface exposes only the non-sensitive `cardano_backend` choice.
- The job is bound to the GitHub Environment `m1b-independent-cardano-preprod`. Configure that Environment with required reviewers and restrict deployment branches to `main` before using it. Store the following six values as Environment secrets: `M1B_RESTORE_ROOT`, `M1B_HOST_ATTESTATION_PATH`, `M1B_MITHRIL_CLIENT_DEB_PATH`, `M1B_MITHRIL_CLIENT_DEB_SHA256_OUT_OF_BAND`, `M1B_MITHRIL_VKEY_PATH`, and `M1B_MITHRIL_VKEY_SHA256_OUT_OF_BAND`.
- Those six secrets are mapped only into the single host-measurement step; they are not job-wide and are not supplied to checkout, Node setup, the report-boundary assertion, evidence-preservation or artifact-upload steps. The non-sensitive backend choice is mapped separately from the dispatch input.
- **External runner isolation is a hard prerequisite.** Before registering the evidence-bearing host with GitHub Actions, configure an access control outside branch-editable workflow code (for example, an organization runner group restricted to this exact workflow, with the job's `main` ref guard retained) so that no other workflow can schedule on the host identity. Verify the effective runner-group/access policy and audit all workflows that can target the runner. Repository scope, labels, this job's `if` condition, the main-only dispatch check, Environment approval and step-scoped secrets do **not** prevent another eligible workflow from running under the same OS identity and reading files that identity can access. If workflow-specific runner isolation is unavailable, do not register the host with this public repository while private attestation/VKey/package files are present; keep the host offline from Actions until an isolated execution design is in place.
- Both checkout steps use `persist-credentials: false`; the workflow does not leave the read-only `GITHUB_TOKEN` in the local Git configuration.
- Every external action is pinned to a full immutable commit SHA: `actions/checkout` v4.4.0 (`11d5960a326750d5838078e36cf38b85af677262`), `actions/setup-node` v4.4.0 (`49933ea5288caeca8642d1e84afbd3f7d6820020`), and `actions/upload-artifact` v7.0.1 (`043fb46d1a93c77aae656e7c1c64a875d1fc6a0a`). The version labels are comments only; GitHub resolves the commit SHA.
- The artifact action uses the Node 24 runtime. The dedicated self-hosted runner must therefore be current enough to support Node 24 action execution before it is registered for this workflow.

The secret-backed host-input environment is present only while the preflight program reads the operator-provided external files. The following report-boundary assertion runs in a separate step without those secrets. The workflow continues to upload only the non-identifying report files, not the original attestation, key, package or database.

Register the actual independent Linux host as a self-hosted GitHub Actions runner with all labels:

- `self-hosted`
- `linux`
- `x64`
- `m1b-independent-cardano-preprod`

The label is only a scheduling constraint. It does not prove that the machine is independent. Do not attach this label to a GitHub-hosted runner, a container, or another process on the candidate-source host.

Install and verify `cardano-node` >= 11.2.4 and the pinned Mithril client `0.14.5+bf2724d` on that host. Run the runner as the dedicated non-root user that owns the private attestation file.

Security requirement: **dispatch this workflow only from `main`, after the preflight code and workflow have been reviewed and merged. Never dispatch it from the topic/PR branch.** The workflow has a job-level ref guard requiring `refs/heads/main`, and checks out the exact reviewed dispatch commit. This is defense in depth for this job only; it is **not** isolation of the self-hosted runner from other workflows that can target its labels. Do not register the evidence-bearing host or place private files on a runner accessible to this repository until the external workflow-level runner isolation prerequisite above is verified.

Then manually dispatch from `main`:

`.github/workflows/m1-b-independent-preprod-host-preflight.yml`

Before dispatch, create/configure the GitHub Environment `m1b-independent-cardano-preprod`, add the six Environment secrets listed above, require a human reviewer, and restrict allowed deployment branches to `main`. Store the absolute restore directory, private attestation path, external Mithril `.deb` and VKey paths, and both separately approved out-of-band SHA-256 digests in those secrets. The manual dispatch form now asks only for the non-sensitive backend choice; the paths and digests are not embedded in the event payload. The workflow has no `push` trigger and does not provision infrastructure or execute a restore. The workflow is intentionally unavailable for execution from the current topic branch until its reviewed changes are merged to `main`.

## 5. Meaning of the result

The machine result is deliberately named:

`PREFLIGHT_PASS_REQUIRES_EXTERNAL_INDEPENDENCE_REVIEW`

A pass confirms only measured capacity, expected executable versions, the external trust-key digest, private-file protections, and the existence/consistency of independence assertions. The report always retains:

- `sourceAuthority: NOT_ESTABLISHED`
- `hostOperatorIndependence: NOT_ESTABLISHED`
- `restorePerformed: false`
- `fullDatabaseRestored: false`
- `ledgerStateReconstructed: false`
- `fullUtxoCompleteness: NOT_ESTABLISHED`
- `ancillaryFilesIncluded: false`
- `productionBootstrapQualified: false`

An independent reviewer must validate the provider/physical-host ownership evidence, candidate-source host identity, actual operator separation, third-party attestation, and out-of-band key provenance before an actual restore is authorized. The report also exposes two unresolved owner policies: attestation freshness (maximum age/future skew) and restore-volume identity. Neither is qualified by a machine PASS.

## 6. Next gate after review

Only after preflight and independent review pass should a separate restore job/runbook:

1. Pin the Mithril release-preprod Genesis Verification Key outside the repository under review.
2. Pin the snapshot digest, beacon, certificate hash, Merkle root, node version, and exact immutable range.
3. Use the official Mithril client to verify the certificate chain and download the complete **core-certified immutable range**. Do not pass `--include-ancillary`.
4. Verify every downloaded immutable file, preserve the official client logs and per-file hashes, and preserve the original snapshot metadata.
5. Start Cardano node 11.2.4+ with the pinned Preprod configuration, allowing it to reconstruct ledger state without importing the uncertified ancillary ledger-state snapshot or latest immutable file.
6. Let Cardano consensus validate/replay and catch up against independently configured Preprod peers. Record the exact network, slot, block number and block hash.
7. At that exact point, capture the complete Whole-UTxO response from the independent node and the candidate source. Preserve raw transport bytes, framing/pagination, response length, row count, canonicalization profile and digest.
8. Compare complete sets, then run omission, duplicate, truncation, false quantity, wrong network, wrong point and forked-point adversarial twins. Each mutation must fail closed.

A fully reconstructed independent node is an independent computational reference grounded in Cardano consensus and a verified bootstrap checkpoint. It is not a succinct cryptographic non-membership proof for every absent UTxO. The final source-authority decision must retain this limitation.

## 7. Non-effects

- No restore or Cardano node startup is performed by this preflight.
- A small private write-probe directory/file is created and removed under `M1B_RESTORE_ROOT` to verify write access; no database or ledger data is created.
- No cloud provider, VM, paid instance, or new infrastructure is selected or provisioned.
- No Preprod/Mainnet wallet, signing key, transaction, or ledger state is mutated.
- No Mithril ancillary files are included.
- No Whole-UTxO source authority is claimed or promoted.
- No Aiken/Plutus validator, V3, Reveal semantics, PRE-RICH rule, economic constant, or 500× multiplier is modified.
- M1-A's previously passed evidence is not reopened or weakened.

## 8. Repository validation record — 2026-12-24

- Agent B branch: `agent-b/m1b-preflight-package-provenance-2026-12-22`; review vehicle: [PR #60](https://github.com/LiberoNuvola/Immortal-Protocol/pull/60).
- Validated implementation head before this runbook-only synchronization: `062f524e51f25d21ba61f942e6c162546236e166`; branch comparison at that point: 24 commits ahead of `main`, 0 behind, exactly four logical files changed. This commit changes only this existing coordination document; no implementation file is changed.
- M1-B PR workflow run [#8](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51511517117): **14/14 contract tests passed, 0 failed, 0 skipped** (earlier package-snapshot and restore-filesystem write-probe suite).
- Latest pre-review M1-B PR workflow run [#21](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51514955418), on head `091ccf8113dc8df9beadfdaedf265a5712b500b5`: **15/15 contract tests passed, 0 failed, 0 skipped**. The independent-host job was skipped as intended. This run validates the pre-review code, not the CodeRabbit corrections recorded below.
- Run #11 failed before checkout because the setup-node pin contained a malformed SHA. The immutable reference was corrected; M1-B runs #13, #14, #18 and #19 then passed.
- Current PR-head checks on `091ccf8113dc8df9beadfdaedf265a5712b500b5`: TypeScript run #53, Protocol Declaration Conformance run #5980, and Algorithmic Governability Adversarial Lab run #7137 succeeded. IMMORTAL Cardano Integration Lab run [#3061](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51514955424) completed with failure after fresh Plutus artifacts were generated. Yaci CLI then exited because command `info` was unavailable outside local-cluster mode; the following Lucid smoke script received `ECONNREFUSED 127.0.0.1:8080`. The ledger smoke transaction did not reach a functioning Yaci endpoint. Classify #3061 as `HARNESS_OR_SETUP_FAILURE` (Yaci startup / local endpoint), not a validator failure or ledger rejection. The earlier #3059 cancellation remains an induced cancellation associated with the runbook push, as described above.
- The independent-host measurement job was skipped on the PR workflow by design. No external host was measured, no restore was started, and no source-authority or operator-independence claim is made.
- CodeRabbit Full Review on head `091ccf8113dc8df9beadfdaedf265a5712b500b5` identified four directly actionable code/privacy findings and one external runner-isolation prerequisite. The corrective commit adds regression coverage for the pre-execution package gate, prerelease version rejection, fixed attestation parse errors and VKey digest redaction. These changes remain unverified until the new head's CI completes.
- Private host paths and out-of-band digests are not workflow-dispatch inputs. Before any authorized host run, the repository operator must create/configure GitHub Environment `m1b-independent-cardano-preprod`, add the six named Environment secrets, enable required human reviewers, and restrict deployments to `main`. This Environment is a prerequisite and has **not** been configured as part of this software-only PR work.
- The workflow uses checkout v4.4.0, setup-node v4.4.0 and upload-artifact v7.0.1 pinned to immutable commit SHAs; checkout credential persistence is disabled. The dedicated self-hosted runner must support the Node 24 runtime used by upload-artifact v7.
- The contract suite covers the pinned Mithril package snapshot and confirms that the exact restore filesystem is write-probed before free capacity is reported. These are software-contract results, not host qualification evidence.
- PR #60 remains open, draft and mergeable. No merge, workflow dispatch, host provisioning, restore, wallet action, deployment or transaction was performed.


## 9. CodeRabbit Full Review — 2026-12-24

CodeRabbit reviewed the four changed files at head `091ccf8113dc8df9beadfdaedf265a5712b500b5`. The following corrections are applied by the subsequent review-fix commit; CI on that commit is still required before treating them as validated:

- Reject a Mithril CLI binary before invoking it when package identity, installed status, package ownership or byte-for-byte payload provenance does not pass.
- Reject a Cardano node prerelease such as `11.2.4-rc1` when the required minimum is stable `11.2.4`.
- Convert malformed private attestation JSON to a fixed error code and suppress raw exception messages from public Actions logs.
- Remove the supplied out-of-band VKey digest value from blocked report contents; retain only a boolean stating whether it matches the pinned expected digest.
- Treat host-runner isolation as an external hard gate. A job-level main/ref guard, labels and Environment approval are not host-wide isolation. Do not register the evidence-bearing runner until an access policy outside branch-editable workflows restricts execution to the approved M1-B workflow; if that cannot be enforced, keep the host offline from Actions.

No Mithril restore, Cardano database reconstruction, Whole-UTxO comparison, source-authority promotion, wallet action, deployment or Preprod transaction is authorized by this review or its corrections.

## 10. M1-B follow-up — 2026-12-26

- Starting implementation head: `fb9274c7be603f0520a0cea5bbb7e253453e0d30`; follow-up hardening commit: [`ac540af4b4e2c5f37fe22c70cf71bc79f481b4c1`](https://github.com/LiberoNuvola/Immortal-Protocol/commit/ac540af4b4e2c5f37fe22c70cf71bc79f481b4c1).
- The Genesis Verification Key check now hashes the original file bytes exactly, without trimming or UTF-8 re-encoding. The existing pinned SHA-256 was verified against the official Mithril release-preprod key at commit `bf2724d8e4f000b01814c84dbceb0ab25dca714c`; the official source contains 236 bytes and no trailing newline.
- Non-root and private-file owner checks use the effective UID. The report explicitly marks attestation freshness as `NOT_ESTABLISHED` and restore volume identity as `NOT_CHECKED`; both are owner-policy decisions, not inferred defaults.
- M1-B workflow run [#23](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51999283250) passed on commit `ac540af4b4e2c5f37fe22c70cf71bc79f481b4c1`; the deterministic contract job passed and the independent-host measurement job was skipped. TypeScript, declaration conformance, algorithmic governability and GitGuardian checks also passed on that commit.
- Kody Code Review on this head identified one remaining privacy issue: the operator-supplied out-of-band Mithril `.deb` digest was copied verbatim into the public report. The follow-up correction replaces that value with a boolean `separatelySuppliedDigestMatchesPinned` and adds a regression assertion that a deliberately incorrect supplied digest is absent from the serialized report.
- The same commit triggered Cardano Integration Lab run [#3145](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51999283193). Fresh Plutus artifacts were generated and Yaci initially started, but the workflow's subsequent non-interactive `yaci-devkit info` invocation reported that the command was unavailable outside local-cluster mode and terminated the running CLI. The following ledger smoke script received `ECONNREFUSED 127.0.0.1:8080`. The real ledger smoke did not reach a running Yaci Store; V3 carrier, Reveal, FundTreasury, Expire and P2.8 gates were skipped. Classify this run as `HARNESS_OR_SETUP_FAILURE`, not a validator failure or ledger rejection. This workflow failure belongs to the shared Cardano Integration Lab lane and is not modified by M1-B.
- The public job log also contains generated local-devnet test-wallet signing material printed during Yaci startup. It is not evidence of a Mainnet or user-wallet key compromise, but the shared workflow should suppress or redact generated test signing keys before publishing logs/artifacts.
- No independent host was registered or measured; no restore, wallet action, deployment, source-authority promotion or on-chain transaction was performed. M1-B remains a software preflight only.
