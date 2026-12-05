# Materios GRANDPA — Substrate 0.16.2 conformance report

Date: 2026-12-05  
Branch: `work/b3-materios-provenance-evidence`  
Scope: the current `poc/materios-grandpa/src/verifier.ts` and `finalityProof.ts` verification path only.

## 1. Upstream implementation pinned by Materios

The Materios partner-chain manifest pins Polkadot SDK tag `polkadot-stable2409-4` in `partnerchain/Cargo.toml`. That SDK workspace pins `finality-grandpa = 0.16.2`.

Reviewed upstream sources:

- [Materios/Substrate justification wrapper at polkadot-stable2409-4](https://github.com/paritytech/polkadot-sdk/blob/polkadot-stable2409-4/substrate/client/consensus/grandpa/src/justification.rs)
- [Substrate GRANDPA primitives at polkadot-stable2409-4](https://github.com/paritytech/polkadot-sdk/blob/polkadot-stable2409-4/substrate/primitives/consensus/grandpa/src/lib.rs)
- [finality-grandpa 0.16.2 validate_commit](https://github.com/paritytech/finality-grandpa/blob/v0.16.2/src/lib.rs)
- [finality-grandpa 0.16.2 round tracker](https://github.com/paritytech/finality-grandpa/blob/v0.16.2/src/round.rs)

## 2. Semantics that the IMMORTAL path now models

1. **Voter-set scope.** `validate_commit` excludes non-voters when determining the round base, GHOST and voting weight. The Substrate justification wrapper still verifies signatures and ancestry for every signed precommit, including non-voters.
2. **Two ancestry bases.** The round/GHOST base is the first precommit with the lowest block number among trusted voters. The wrapper's outer ancestry proof uses the first lowest-numbered precommit across the entire commit, including non-voters. These are distinct checks and must not be collapsed.
3. **Round base and GHOST.** The commit target must equal the precommit GHOST calculated by the round graph. It is not necessarily the lowest precommit target.
4. **Duplicates and equivocation.** An exact repeated (precommit, signature) is ignored for weight. A second distinct signed precommit marks the voter as an equivocator; that voter's weight is included at every node in the round vote graph. Further distinct votes do not add weight, but the Substrate wrapper still verifies their signatures and ancestry routes.
5. **Ancestry header set.** Substrate builds its ancestry lookup through a hash map, so exact repeated headers collapse. After the wrapper verifies all precommit routes, every supplied header must have been used; redundant headers reject.
6. **Quorum.** The threshold is strictly greater than two thirds of the trusted voter set's total weight.

The code does not reproduce Materios authority selection and does not construct an initial trusted authority state from genesis. Those remain separate proof obligations.

## 3. IMMORTAL implementation and test coverage

Changed in the existing Agent C branch:

- `poc/materios-grandpa/src/verifier.ts`: verifies every signed precommit; calculates unique participating trusted weight; validates both ancestry bases; models duplicate/equivocation vote tracking and the precommit GHOST.
- `poc/materios-grandpa/src/finalityProof.ts`: passes the already supplied trusted authority state into the ancestry/GHOST verification boundary.
- `poc/materios-grandpa/test/substrate-grandpa-conformance.test.ts`: 11 targeted synthetic conformance vectors covering:
  - lowest trusted-voter base and descendant GHOST;
  - a claimed target that is not the GHOST;
  - exact duplicate votes and repeated ancestry headers;
  - duplicate votes not multiplying signer weight;
  - equivocation weight across the vote graph;
  - two signatures over one precommit;
  - third distinct vote handling;
  - non-voter signatures without voting weight;
  - unused ancestry headers;
  - a non-voter lowering the outer ancestry base without affecting the voter-set GHOST;
  - rejection when a trusted voter precommit is not a descendant of the round base.

Existing verifier unit fixtures were also changed to use internally consistent base/GHOST ancestry. No synthetic fixture is represented as live Materios evidence.

## 4. CI evidence

[Materios Canonical Evidence & Finality Boundary — run #47494188065](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/47494188065) completed successfully on the conformance implementation revision.

Observed output:
- 19 test files passed;
- 181 tests passed;
- TypeScript build succeeded;
- checkpoint-side canonical evidence, execution-proof, RPC B3 and typecheck steps succeeded.

This CI result demonstrates software conformance for the tested cases. It does **not** authenticate a Materios authority set, prove a real block final, or close B3-A/B3-C.

## 5. Separate live-evidence result — still blocked

The subsequent B3 execution workflow on the same verification code continues to distinguish software correctness from live evidence acquisition:

- The dense public-RPC scan returned no GRANDPA justification in the recent 1,025-block window ending at block 3,022,917.
- The raw WebSocket candidate at block 2,509,824 was rejected as a finality witness because its hash was not matched by the HTTP route or a verified local snapshot. Its previously recorded cryptographic precommit checks do not authenticate the authority set or transport provenance.
- The official snapshot probe classified the candidate as outside the retained 256-block state window. A diagnostic trap bug that concatenated two JSON array outputs when no voter log lines existed has been fixed; this only restores valid diagnostic JSON and does not extend the snapshot's history or weaken the window check.
- The genesis-anchored digest-history scan therefore still has no admissible snapshot evidence from which to reconstruct the missing authority history.
- The initial `TrustedAuthorityState` genesis-bootstrap provenance remains a separate unresolved trust boundary.

## 6. B3 status and non-regression

| Gate | Status | Reason |
| --- | --- | --- |
| B3-A finality and authority provenance | **OPEN** | No real justification verified at the required historical target against a genesis-rooted authority history and ordered transitions |
| B3-B storage / anchor | **PARTIAL** | Existing live Rust proof is for `OrinqReceipts::Receipts[receiptId]`, not the required `OrinqReceipts::Anchors[anchorId]` at the authenticated checkpoint |
| B3-C RootProof composition | **OPEN** | No complete real composition proof binds finality, exact AnchorRecord inclusion, runtime execution and Beacon/checkpoint semantics |

No changes were made to Plutus V3, Reveal, PRE-RICH economics, the 500× multiplier, Materios selector semantics, or authority-selection policy. No branch was created. B3 remains **OPEN / NOT APPROVED** until the real-evidence acceptance gates in the frozen composition contract pass.
