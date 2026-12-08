# Agent A — PRE-RICH canonical ticket serial encoding v1

**Date:** 8 December 2026  
**Status:** design proposal — not approved for implementation or deployment  
**Branch:** `design/b1-ticket-serial-encoding-v1`  
**Base commit:** `ee9e068b4d269de63ae1c1e3cb7d409a9ad02977`  
**Related work:** LIB-5, LIB-6, LIB-7; GitHub issues #53/#54; PR #52 (evidence-only)

## 1. Decision proposed

Adopt one versioned, fixed-width encoding for all newly issued PRE-RICH ticket serials:

**Encoding identifier:** `PRE-RICH-TICKET-SERIAL-U53BE7-V1`  
**Domain:** unsigned integer `0 .. 9,007,199,254,740,991` (`2^53 - 1`)  
**Representation:** exactly seven bytes, unsigned big-endian, no trimming of leading zero bytes.

The selected bound deliberately matches the current TypeScript producer's `Number.isSafeInteger` domain. It avoids silently claiming support for integers that JavaScript `number` cannot represent exactly. A later move to a wider `bigint` serial domain would require a separately versioned encoding and explicit migration; it must not be inferred from this proposal.

The Cardano asset-name limit is 32 bytes, so a fixed seven-byte name is within the ledger limit. The encoding is injective over the declared domain: two different in-range integers produce different seven-byte strings.

This is a proposal to freeze the identity contract, not approval to change validators, policies, ABI, scripts, or deployment.

## 2. Source finding

At the reviewed branch head:

- `plutus/MintPolicy.hs` defines `tokenNameFromInteger n = TokenName (integerToBuiltinByteString n)`, where `integerToBuiltinByteString n = consByteString n emptyByteString`. It therefore emits one byte in the current implementation.
- The Plutus V1/V2 builtin semantics reduce the first `consByteString` argument modulo 256; they do not encode an arbitrary integer as a decimal string or a multi-byte integer.
- `src/mint.ts` parses the Counter as a JavaScript `number`, checks `Number.isSafeInteger`, then derives `tokenNameAscii = String(n)` and `tokenNameHex = strToHex(tokenNameAscii)`. This UTF-8 decimal value is used as the asset name and `pdTicketName`.
- The TypeScript producer uses UTF-8 decimal bytes for the `ticketId` argument to `ticketCommitment` and stores those same bytes in `pdTicketName`. The Plutus `PrizeValidator` recomputes the commitment from `pdTicketName`, but the MintPolicy's `newPrizeDatumValid` computes the initial commitment from `expectedNameBytes`, which comes from the current one-byte `tokenNameFromInteger n`. Thus the source disagreement affects both the minted asset name and the MintPolicy's initial commitment preimage. This is a source-level mismatch; the canonical Issue/Yaci path has not yet been qualified.

Examples of current source disagreement:

| Counter | Current Plutus V2 name | Current TypeScript name |
|---:|---|---|
| 0 | `00` | `30` |
| 9 | `09` | `39` |
| 10 | `0a` | `3130` |
| 255 | `ff` | `323535` |
| 256 | `00` | `323536` |

**Classification:** source-review finding. This mismatch has not yet been reproduced as a canonical MintPolicy/Yaci issuance transaction. The caller-controlled-policy probes in #54 do not qualify the canonical MintPolicy path.

## 3. Canonical v1 byte mapping

For serial (n), define seven bytes:

`b[i] = floor(n / 256^(6-i)) mod 256`, for `i = 0..6`.

The asset name is `b[0] || b[1] || ... || b[6]`, in that order. The bytes are always present, including leading zeroes.

Required vectors:

| Decimal serial | Seven-byte asset name (hex) |
|---:|---|
| 0 | `00000000000000` |
| 1 | `00000000000001` |
| 9 | `00000000000009` |
| 10 | `0000000000000a` |
| 255 | `000000000000ff` |
| 256 | `00000000000100` |
| 257 | `00000000000101` |
| 65,535 | `0000000000ffff` |
| 9,007,199,254,740,991 | `1fffffffffffff` |
| 9,007,199,254,740,992 | **reject** |

The serial 256 must not alias serial 0. No wraparound, truncation, variable-width encoding, signed representation, or decimal-ASCII conversion is permitted for v1.

## 4. On-chain implementation contract (Plutus V2)

Before deriving a token name, the canonical MintPolicy must require:

- `n >= 0`;
- `n <= 9,007,199,254,740,991`;
- the serial-name encoder returns exactly seven bytes.

The Plutus implementation must derive each byte using integer quotient/remainder against powers of 256, then pass only values in `0..255` to `consByteString`. The current one-call `consByteString n emptyByteString` implementation must not remain as a fallback.

The on-chain helper should be a total, bounded function over the accepted serial domain (or fail closed outside it). It must not depend on Plutus V3-only builtins. Do not edit any V3 source or artifact as part of this work.

The MintPolicy positive Issue path continues to require the existing same-transaction structure: exact ticket mint, Counter input and `n -> n+1` continuation, PrizeDatum, Treasury payment, and B1 reservation. LIB-5 still needs B1 itself to authenticate that the MintPolicy is the authoritative one; the current mismatch fix alone does not close that authority boundary.

## 5. Off-chain implementation contract (TypeScript)

The producer must encode the exact same seven raw bytes. It may keep the decimal string for display and APIs, but it must not use that string as the asset-name bytes.

Given the already-parsed safe integer `n`:

1. convert it exactly to `BigInt(n)`;
2. fill a seven-byte array from the least-significant byte into index 6, shifting right by eight bits on each iteration;
3. serialize that array as the seven-byte asset name;
4. use those exact seven bytes for the mint unit and the `pdTicketName` datum field.

For v1, the `ticketId` field in the commitment preimage must use these same seven canonical bytes (not UTF-8 decimal display text). Because this changes the preimage, newly issued v1 tickets must use the explicit commitment domain `PRE-RICH/TICKET/SERIAL-U53BE7/V1` in both Plutus and TypeScript; they must not reuse the legacy domain `PRE-RICH/TICKET/V2`. Keep the SHA-256 construction, field framing and field order unchanged. The Plutus MintPolicy and PrizeValidator, and the TypeScript producer, must all select the same immutable identity profile for each ticket. The version selector must be tied to the new policy/script or an explicit immutable datum/profile field; it must not be inferred ambiguously from display text. Existing tickets remain on the legacy `PRE-RICH/TICKET/V2` commitment path or require an explicit migration. Reveal retains the same recompute-and-compare validation semantics, but verifies the versioned commitment profile appropriate to the issued ticket. Add full cross-language test vectors for both the exact preimage bytes and SHA-256 commitment output. This is an identity/profile change for new issuance, not authorization to alter randomness derivation, outcome computation, Reveal state transitions, game rules or lifecycle semantics.

The current `ticketNonce` field may remain a separate application integer. Do not silently conflate a display serial, token-name bytes, and ticket nonce; document their respective representations.

## 6. Counter exhaustion and monotonicity

The last allowed minted serial is `2^53 - 1`. Its transaction may advance the stored Counter to `2^53`; any later Issue must fail closed before name creation or minting. The counter must never wrap back to zero or reuse an earlier asset name.

A separate source-level question must be characterized before implementation: `plutus/CounterValidator.hs` currently checks a continuing Counter output at `current + 1` and preserves its ADA, but the inspected body does not itself require the canonical MintPolicy mint to be present. Test whether a Counter-only increment can be submitted without a ticket mint. If it can, document whether permissionless serial skipping is intended and whether it creates a practical counter-exhaustion/denial-of-service authority. Do not add a circular MintPolicy parameter to CounterValidator as an assumed fix; any authority binding needs a non-circular topology decision.

The uniqueness argument is conditional on the authoritative Counter UTxO remaining singleton, monotonic and non-reinitializable. Prove these conditions from validator/policy paths and exact ledger tests rather than relying on front-end behavior.

## 7. Required test matrix

### Encoding parity (pure/unit tests)

- [ ] Assert every vector in section 3 in TypeScript.
- [ ] Assert the same vectors in Plutus V2.
- [ ] Assert exactly seven bytes for every accepted serial.
- [ ] Assert 256 differs from 0; 257 differs from 1.
- [ ] Reject `-1`, `2^53`, and values above the declared maximum.
- [ ] Assert decimal display formatting is independent of the bytes.
- [ ] Assert the v1 commitment domain is exactly `PRE-RICH/TICKET/SERIAL-U53BE7/V1` in both Plutus and TypeScript and differs from legacy `PRE-RICH/TICKET/V2`.
- [ ] Assert full commitment preimage and SHA-256 digest parity across Plutus and TypeScript for fixed v1 vectors.
- [ ] Assert legacy tickets remain on the legacy domain/path and are not silently reinterpreted as v1.

### Canonical local-Yaci issuance (ledger tests)

- [ ] Positive: canonical MintPolicy + Counter + Treasury receipt + PrizeDatum + B1 reservation in one transaction at serials 0, 9, 10, 255, 256, 257 and maximum supported serial (with a separate fixture for the maximum if practical).
- [ ] Negative: datum and token name use the legacy decimal-ASCII encoding while the policy expects v1.
- [ ] Negative: one-byte/truncated name, wrong-width name, wrong endianness and leading-zero-trimmed name.
- [ ] Negative: `2^53` and negative Counter values fail closed.
- [ ] Negative: caller-controlled native policy cannot pass B1 TicketIssued without the canonical path (LIB-5).
- [ ] Counter-only increment is tested and classified separately.
- [ ] Capture exact commit SHA, script hashes, transaction ids, input/output UTxOs, ledger traces and artifact digest.

### Receipt/carrier integration (LIB-6, later gate)

- [ ] Receipt policy uses exactly the canonical seven-byte name.
- [ ] The receipt is minted only with the canonical ticket Issue.
- [ ] EXPIRE consumes/burns exactly the matching receipt, not the ordinary NFT.
- [ ] The ordinary ticket NFT may be absent after voluntary burn without blocking authentic permissionless EXPIRE.
- [ ] Receipt remint/replay for a closed serial is rejected.
- [ ] Forged, wrong, duplicate, zero-quantity and mismatched-name receipts fail at the intended identity guard.
- [ ] SyncBeacon, Reveal and Claim preserve the receipt under the established lifecycle rules.

A test is not a pass if it stops in the builder, provider, script compilation, or fixture layer. It must reach the intended ledger validator and produce a declared result.

## 8. Counter authority and singleton state — additional blocker

A source review of the current Counter path found a separate authority gap that must be resolved before treating serial monotonicity or the v1 name-uniqueness proof as established.

- `CounterValidator.mkValidator` takes the current integer from the Counter datum. It finds the currently spent input, requires exactly one output at that same script address with datum `current + 1`, and requires the continuing output's ADA not to decrease.
- The validator body does not inspect `txInfoMint`, require a ticket mint, require the canonical MintPolicy, require a signer, or authenticate a unique Counter marker asset.
- `MintPolicy.findCounterInputs` selects inputs by the configured Counter script hash and expects exactly one such input in the transaction. It does not authenticate a unique marker token or a one-time initialized Counter identity.
- A public script address can receive datum-bearing outputs without executing its spending validator. A caller may therefore be able to create a parallel Counter UTxO at that address with an arbitrary datum, then spend it through the current `n -> n+1` predicate.

Potential effects include permissionless serial skipping/exhaustion, parallel Counter states, and a counterfeit Counter input being selected by the canonical MintPolicy path. These are **source-derived risks**, not yet a ledger-reproduced exploit. The Yaci trace must establish whether the current validator accepts (a) a counter-only increment with empty mint and (b) a caller-created lower/parallel Counter UTxO spent to its own n+1 continuation while the other Counter UTxO remains unspent.

Required design gates before canonical MintPolicy/Counter work:

1. Decide and enforce an authoritative singleton Counter identity, not merely a datum at a public script address.
2. Prevent unauthorized spending of the live Counter, including counter-only increments that are not coupled to a valid Issue.
3. Prevent a second/parallel Counter UTxO from being used as the unique Counter input to MintPolicy.
4. Prove the authorization topology is non-circular. Do not add a direct CounterValidator → MintPolicy parameter without a complete dependency-graph analysis; MintPolicy already depends on the Counter script hash.
5. Test serial skip, rollback/fork, duplicate Counter UTxOs, empty mint, and canonical Issue in local Yaci with exact transaction and UTxO evidence.

A second dedicated local-Yaci probe has now been added at `audit/agent-a/parallel-counter-utxo-yaci.ts`. It creates two independent outputs at the public Counter script address in one ordinary wallet transaction: an anchor datum 777 and a candidate forged datum 5. It then spends only the latter through the actual CounterValidator with an output datum 6 and checks that the anchor UTxO remains unspent. This is intentionally a separate probe from the empty-mint single-input test. Both probes are now steps in `.github/workflows/agent-a-b1-serial-candidate.yml`, executed sequentially in the same isolated local-Yaci job after fresh Plutus artifact compilation and devnet bootstrap. Run #3 is the active evidence run; the parallel probe has not yet reached its execution step at the current checkpoint. No ledger classification is available until the probe submits and observes the exact UTxO result.

Source interpretation:
- A payment to a script address does not execute that address's spending validator at output-creation time; validation occurs when an output is later spent.
- The current Counter script hash is the only Counter identity used by `MintPolicy.findCounterInputs`; a unique marker token or authenticated genesis reference is not checked there.
- The current `src/mint.ts` producer separately checks `lucid.utxosAt(counterAddress).length === 1` before constructing its own Issue transaction, so the ordinary DApp path fails closed when multiple Counter-address UTxOs are visible. This off-chain guard does not change the on-chain MintPolicy predicate: a manually constructed transaction can select a single caller-created Counter UTxO while leaving another Counter UTxO unspent, if all other sale conditions are met.
- If the parallel probe is accepted by Yaci, it establishes that multiple Counter UTxOs can coexist and a caller-created one can be spent through the current CounterValidator. It still does not by itself prove a complete canonical ticket issuance using the counterfeit Counter; a separate full MintPolicy + PrizeValidator + Treasury + B1 reservation Issue trace is required to prove that end-to-end effect.

The seven-byte serial encoding candidate does not solve this Counter authority problem by itself. Serial uniqueness/no-reuse claims remain conditional until the Counter authority and singleton invariant are independently qualified.

## 9. Impact hypotheses and proof levels

The Counter authority findings have three distinct possible consequences. Keep them separately classified:

1. **DApp availability denial (source-derived):** the ordinary `src/mint.ts` producer requires exactly one UTxO at `counterAddress`. A caller-created second output at the public Counter script address can make the producer reject Issue as ambiguous. This is a fail-closed UI/producer behavior, but it can be abused as a denial of service if arbitrary outputs are accepted and indexed.
2. **Serial skipping/exhaustion (source-derived):** the current CounterValidator appears to accept a spend of the active Counter input with no mint operation, provided the same-address continuation has datum `n+1` and preserves ADA. Repeated permissionless increments can consume serials and potentially exhaust the safe serial domain.
3. **Manual counterfeit Issue / duplicate token-name possibility (source-derived, not yet established):** MintPolicy selects exactly one Counter input from the submitted transaction by Counter script hash, reads its datum `n`, and expects a single minted ticket whose name is derived from `n`. It does not prove that the selected input is the unique canonical ledger Counter UTxO, and it does not check historical supply of the derived ticket asset. A manually constructed transaction might therefore select a caller-created Counter UTxO carrying the same datum as the authentic Counter while leaving the authentic UTxO unspent. If the rest of the MintPolicy, PrizeValidator, Treasury and B1 Pool conditions can be satisfied, this may permit duplicate ticket-name issuance. This is a threat hypothesis only; do not call it a demonstrated exploit without a full canonical Issue ledger trace.

The normal DApp producer's singleton-count check mitigates the ordinary client path but does not substitute for on-chain singleton authentication. Required evidence tiers:
- CounterValidator predicate unit test: proves only the pure predicate.
- local Yaci empty-mint Counter spend: proves or rejects permissionless mutation of a chosen Counter input.
- local Yaci parallel Counter output and spend: proves or rejects parallel/counterfeit state acceptance.
- full canonical MintPolicy + PrizeValidator + Treasury + B1 reservation Issue trace using a counterfeit Counter while an authentic Counter UTxO remains unspent: required before classifying duplicate serial/token-name issuance.
- DApp producer test with multiple Counter UTxOs: demonstrates its existing fail-closed behavior, not on-chain security.

## 10. Candidate non-circular Counter authority topology (not approved)

A design option worth validating is to replace address-only Counter identity with a unique one-shot authority marker, and to make the Ticket MintPolicy independent of the CounterValidator hash.

### Proposed dependency order

1. **CounterAuthorityPolicy** — a separate one-shot minting policy parameterized only by a deployment-controlled seed TxOutRef and fixed marker token name. It mints exactly one marker NFT and has no CounterHash or Ticket MintPolicy parameter.
2. **Ticket MintPolicy** — receives the CounterAuthority marker policy ID/name plus the existing PrizeValidator, Registry, Treasury, B1 Pool and Oracle parameters. It does not receive CounterHash. It finds exactly one input carrying the authority marker NFT, reads its counter datum n, validates the serial ticket mint and all existing canonical sale conditions, and requires exactly one marker-bearing continuation with datum n+1.
3. **CounterValidator** — is parameterized with the independent marker identity and the now-derivable Ticket MintPolicy ID. It requires the spent input and exactly one continuation at its own address to carry the same unique marker; it also requires exactly one expected ticket asset under the canonical Ticket MintPolicy ID to be minted in the same transaction. Therefore a Counter-only increment with empty mint fails, and a caller-created Counter UTxO without the marker cannot be spent as the authoritative Counter.
4. Derive the parameterized CounterValidator hash/address after the Ticket MintPolicy ID is fixed. The Ticket MintPolicy has no dependency on that hash, so no CounterHash ↔ TicketMintPolicy cycle is introduced.

### Required on-chain conditions

- CounterAuthorityPolicy consumes its exact deployment seed input once and mints exactly one marker NFT; no subsequent remint is possible.
- The one-shot policy itself does not pin the marker output to CounterValidator's address, because adding that script hash would recreate a dependency cycle. Therefore the seed input must be controlled by the deployment authority; the bootstrap transaction must be constructed to pay the marker into the exact CounterValidator address, and a deployment preflight must verify on-ledger that the only marker unit is in that exact UTxO. The Ticket MintPolicy should additionally require the marker input to have a script credential. This bootstrap/address-binding obligation is an explicit trust and evidence boundary, not something the one-shot policy proves by itself.
- At genesis/migration, the marker is placed in the single canonical Counter UTxO with the existing serial datum.
- CounterValidator requires marker amount exactly one on its own input, and exactly one continuing output at its own script address carrying marker amount one. Preserve the existing n -> n+1 datum condition and non-decreasing ADA rule.
- CounterValidator checks the same transaction mints exactly one serial NFT under the fixed Ticket MintPolicy ID with the name derived from the current n. It does not need to verify the rest of the ticket sale; Ticket MintPolicy continues to enforce canonical Prize, Registry, Treasury and B1 Pool conditions.
- Ticket MintPolicy selects the Counter by the unique marker, not by CounterHash; it rejects zero/multiple marker inputs, checks the marker is retained by exactly one continuation, and verifies the continuation datum is exactly n+1.
- Ticket MintPolicy continues to enforce the existing price, PrizeDatum, commitment, registry, Treasury and Pool reservation checks. Their economic semantics remain untouched.
- The marker identity is also what EXPIRE/receipt design may reference if it needs to authenticate the canonical issuance authority; do not assume that is solved automatically.

### Benefits and unresolved risks

- A caller can still create arbitrary outputs at the public Counter address, but they lack the unique marker and cannot spend them through CounterValidator or satisfy Ticket MintPolicy's authority-input selection.
- An empty-mint Counter advance is rejected because the required canonical ticket asset is absent.
- The Ticket MintPolicy no longer needs CounterHash, removing the direct circular dependency.
- The design adds one new policy, one marker NFT and versioned Counter deployment/migration. Exact bootstrap authority, marker custody, reorg/replay behavior, token-name binding, execution budget, min-ADA, transaction size and rollback must be tested.
- This topology is a **candidate design**, not an implementation decision. It requires Haskell/TypeScript parity, policy dependency graph review, a full canonical Issue Yaci trace, counter-only rejection, fake/parallel Counter rejection, duplicate marker and marker remint rejection, and migration rehearsal before approval.

## 11. Migration and compatibility

This encoding is not retroactive. Existing ticket asset names, datum fields, commitments and script identities must not be reinterpreted as v1.

Before any implementation PR is deployment-eligible, provide:

- old and new ticket MintPolicy IDs;
- old and new PrizeValidator/B1 script hashes and addresses, if parameters or source changes alter them;
- mapping/treatment of already-issued tickets and outstanding liabilities; legacy tickets must continue to be verifiable under their legacy commitment domain/identity path or be handled by an explicit migration, never silently reinterpreted as v1;
- whether legacy tickets remain operable under a separate versioned path;
- carrier/receipt initialization and authority;
- cutover, pause, rollback and recovery procedure;
- exact transaction-size, execution-unit and minimum-ADA measurements, including receipt/reference-input overhead.

No retroactive migration, silent policy-ID switch, or deployment to Preprod/Mainnet is authorized by this design note.

## 12. Non-regression and disposition

- PR #52 remains open, Draft, and evidence-only. Do not add hardening code to it.
- Hardening belongs in a separate implementation PR after design review.
- No Plutus V3 changes.
- No Reveal semantic changes; only a versioned identity-byte contract for new issuance is proposed.
- No change to 500×, economic constants, Pool Value guard or B2 carrier.
- No Preprod/Mainnet transaction, deployment or authorization.
- LIB-5/LIB-6/LIB-7 remain open until their independent exit criteria are met.

**Disposition:** candidate encoding for review. It resolves the present one-byte/ASCII ambiguity at specification level, but is not yet a tested implementation or a qualified canonical Issue path.
