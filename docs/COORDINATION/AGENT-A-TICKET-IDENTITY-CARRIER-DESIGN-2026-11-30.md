# Agent A — PRE-RICH ticket identity: carrier and receipt design

**Date:** 30 November 2026  
**Status:** design proposal only — not approved for on-chain implementation  
**Branch:** `audit/claim-b1-conformance`  
**Scope:** Issues #53 and #54  
**Explicit exclusions:** Plutus V3, Reveal semantics, 500×, economic parameters, Preprod/Mainnet deployment

## 1. Executive decision

A single immutable carrier that stores the canonical ticket MintPolicy ID is necessary to remove the direct circular dependency, but it is **not sufficient by itself** to authenticate an individual Prize input.

The candidate design therefore has two distinct proofs:

1. **Collection identity:** one immutable, seed-authenticated `TicketIdentityAuthority` carrier pins the authorized ticket MintPolicy ID, network/profile, identity version and ticket-name encoding version.
2. **Per-ticket issuance provenance:** a separate, non-transferable `TicketIssueReceipt` NFT is minted atomically with the canonical ticket and placed in that ticket's Prize UTxO. It remains there while the ticket is Pending/Revealed/Claimed. EXPIRE consumes and burns this receipt, while the ordinary transferable ticket NFT remains independently held by its owner and may already have been voluntarily burned.

The receipt is not the ticket and carries no economic value. It is a one-use proof that the exact Prize datum was admitted through the canonical issuance path.

This is a candidate topology to validate with Plutus and Yaci tests. It is an Agent A component and must be implemented independently; do not reuse, modify or couple it to Agent B's B2 Control Carrier. No validator, policy, datum ABI or economic rule is changed by this document.

## 2. Source-grounded findings

### 2.1 TicketIssued currently trusts datum-selected identity

In `plutus/B1PrizePool.hs`, `TicketIssued` checks that `pdTicketPolicy` and `pdTicketName` are non-empty, then calls `ticketMinted` with those datum-supplied fields. That helper checks quantity 1 under the supplied policy/name; the B1 validator is not currently parameterized with the canonical ticket MintPolicy identity.

The canonical `MintPolicy.mkPolicy` does stronger work when it is invoked: it checks its own currency symbol, the next serial name, Counter advancement, the Prize datum, Treasury payment and B1 reservation in the same transaction. But B1 `TicketIssued` does not independently require the canonical MintPolicy to be invoked.

The local-Yaci reproduction recorded in Issue #54 is therefore specifically an unauthorized B1 accounting/ticket-issuance transition. It is not evidence of physical Pool Value drain or payout extraction.

### 2.2 EXPIRE trusts the PrizeDatum's identity fields

In `plutus/PrizeValidator.hs`, `validateExpire` validates expiry and the Pool accounting transition but does not authenticate the datum-selected ticket asset.

In `plutus/B1PrizePool.hs`, `TicketExpired` decodes a Prize input and applies the reserve/liability transition without independently proving that the Prize input carries an issuance-authenticated ticket identity.

A datum at a public script address is not, by itself, evidence that the intended validator created it: anyone can create an output at a script address without executing that script.

### 2.3 Direct PrizeValidator → MintPolicy parameterization is circular

The current script graph is:

```text
PrizeValidator → PrizeHash
B1PrizePool(PrizeHash) → B1Hash
MintPolicy(PrizeHash, B1Hash, ...) → TicketPolicyId
```

If PrizeValidator directly received TicketPolicyId as a parameter, the graph would become:

```text
PrizeHash → TicketPolicyId → PrizeHash
```

That is a circular hash dependency. The same issue applies to adding TicketPolicyId directly to B1 if the resulting B1 hash is already a MintPolicy parameter.

### 2.4 Burn and transferability constrain the proof

The existing `MintPolicy` has an independent exact-single-burn branch. It permits one token name under its own currency symbol to be burned without executing the issuance branch.

PRE-RICH's application specification says tickets are transferable and that transfer preserves the economic right. It also says voluntary burn gives no refund, bonus or additional economic right. Claim currently finds the ticket NFT in a public-key input and requires that owner's signature; EXPIRE is designed as an expiry/accounting transition, not an owner-signed ticket transfer.

Therefore:

- EXPIRE must not require the transferable ticket NFT to be in the Prize input or wallet.
- The ordinary ticket NFT must remain independently transferable.
- A proof based only on the present existence of the ordinary ticket NFT would fail after a permitted voluntary burn.
- A proof based only on the global authorized policy ID would still permit a forged Prize datum to reuse a previously valid-looking serial unless the individual issuance and one-time closure are also authenticated.

## 3. Candidate topology

### 3.1 Immutable collection-identity carrier

Introduce an independent `TicketIdentityAuthority` script and a one-shot marker minting policy. Their identities are derived only from deployment seed/reference and authority configuration; neither depends on PrizeHash, B1Hash or TicketPolicyId.

The carrier's one permanent UTxO contains:

- exactly one unique carrier marker NFT;
- inline datum with schema/version;
- Cardano network identifier;
- PRE-RICH profile/protocol version;
- identity version;
- canonical ticket MintPolicy ID;
- ticket-name encoding version;
- receipt-policy identity/version;
- activation/deployment reference.

The marker minting policy must enforce the one-shot seed, exact marker quantity, authorized initialization, exactly one carrier output, correct carrier address and decodable datum. The carrier must be immutable after activation (preferably no spend path). A fake output at the same public script address is not authoritative unless it contains the unique marker.

The carrier datum is initialized only after the script graph has produced the canonical TicketPolicyId. A wrong initialization fails closed; changing it later is not an ordinary update.

### 3.2 Independent per-ticket receipt policy

Introduce a separate `TicketIssueReceiptPolicy`. Its script identity must be derived without depending on PrizeHash, B1Hash or TicketPolicyId, so it is available before the dependent Prize/B1/MintPolicy graph is closed.

On the Issue/mint path it must:

1. require exactly one reference input containing the authenticated carrier marker and a decodable active carrier datum;
2. read the canonical ticket MintPolicy ID from that datum;
3. require exactly one canonical ticket mint entry under that policy and exactly one token name;
4. require the receipt mint to have exactly one entry, quantity +1, with the **same token name** as the canonical ticket minted in that transaction;
5. require the canonical ticket mint to be quantity +1 (not a burn);
6. require the receipt token to be delivered to the Prize output whose datum names the same canonical policy/name;
7. fail on missing/duplicate carrier input, missing/duplicate Prize output, mismatched names, wrong policy, duplicate receipt quantity or unrelated extra receipt-policy mint entries.

The receipt policy does not decide price, payout, solvency or Treasury amounts. Those remain under the current economic and canonical MintPolicy/B1 guards.

Using the same token name under a different receipt policy avoids expanding the ticket token-name encoding. The receipt asset is identified by `receiptPolicyId + ticketName`.

### 3.3 Prize/B1 lifecycle checks

The configured receipt-policy identity and immutable carrier marker identity are passed to PrizeValidator and B1 as independent deployment parameters. They are known before the canonical ticket MintPolicy is derived; this preserves a non-circular graph.

Both scripts must validate the same receipt relationship:

- **TicketIssued:** B1 requires the receipt mint and the matching receipt token in the new Prize output, in addition to the canonical identity path.
- **SyncBeacon / Reveal:** the receipt remains in the Prize input and is preserved in the continuing Prize output. No change to Reveal computation, registry semantics or V3.
- **Claim:** the canonical ticket NFT remains in the owner's public-key input and the owner signs as today. The receipt remains in the continuing Prize output. A burned/missing ticket NFT cannot be used to manufacture an owner claim.
- **EXPIRE:** both PrizeValidator and B1 require exactly one matching receipt token in the consumed Prize input. The transition remains permissionless and does not require the ordinary ticket NFT to be present.
- **EXPIRE closure:** the matching receipt token is burned in the same transaction. No continuing Prize output is allowed, as today. The ordinary ticket NFT is not spent, transferred or burned by EXPIRE.

The receipt minting policy's burn branch must accept only the exact single receipt burn and require the matching receipt token to be consumed from the Prize input. PrizeValidator's existing lifecycle rules must ensure that SyncBeacon, Reveal and Claim preserve the full Prize Value; only valid EXPIRE may consume the Prize UTxO without a continuing Prize output. The Yaci tests must prove that the receipt cannot be burned through another path.

### 3.4 Replay resistance after burn

The per-ticket receipt must not be re-mintable after EXPIRE. Its mint branch is coupled to a fresh canonical ticket mint in the same transaction. The canonical MintPolicy already requires the current Counter serial and its advancement from n to n+1.

Before relying on this property, explicitly qualify:

- the exact serial-name encoding and its valid range;
- strict monotonicity and absence of wraparound/reinitialization;
- the inability to mint a second canonical ticket with a previously used serial;
- the receipt policy's same-transaction binding to the canonical +1 mint.

Do not infer historical issuance merely from a datum-supplied serial or a current Counter comparison without a proof that the serial space is monotonic, gap-free and non-reusable under the deployed policy.

## 4. Dependency order

The candidate avoids the current cycle only if the order is kept explicit:

1. Freeze independent carrier validator and seed-bound carrier marker policy.
2. Freeze independent receipt policy using only the carrier marker identity and receipt rules.
3. Derive the carrier marker and receipt policy IDs.
4. Parameterize PrizeValidator with carrier marker identity + receipt policy identity; derive PrizeHash.
5. Parameterize B1 with PrizeHash + carrier marker identity + receipt policy identity; derive B1Hash.
6. Derive canonical ticket MintPolicy using the existing Counter, Prize, Registry, Treasury and B1 dependencies; obtain TicketPolicyId.
7. Initialize the immutable carrier datum with that TicketPolicyId and frozen identity/encoding versions.
8. Only then qualify the canonical Issue transaction and the complete lifecycle.

The carrier initializer must be authorized and one-shot. After initialization, the ticket policy identity is immutable. A new identity version requires a new carrier and a deliberate migration, not a silent datum edit.

## 5. Alternatives explicitly rejected or insufficient

| Candidate | Why it is insufficient |
|---|---|
| Add TicketPolicyId directly to PrizeValidator parameters | Circular dependency through PrizeHash/B1Hash/MintPolicy |
| Trust pdTicketPolicy/pdTicketName in PrizeDatum | Datum is not an authenticated issuance record |
| Check only that the datum-selected NFT exists in an input | A caller-controlled policy can mint a lookalike; an NFT may also be voluntarily burned |
| Require the ticket NFT in Prize input | Breaks current wallet-held transferability and does not match Claim's owner-input model |
| Require the ticket NFT in the wallet during EXPIRE | Breaks permissionless EXPIRE and fails after a permitted burn |
| Global carrier containing only canonical TicketPolicyId | Pins the collection, but does not prove this particular Prize datum was created by an authorized Issue or prevent serial replay |
| Compare serial only to current Counter | Not accepted as sufficient until the deployed serial encoding, monotonicity, range and no-reuse behavior are proven; it does not by itself bind a specific Prize UTxO to an unclosed issuance |

## 6. Required adversarial evidence before implementation is considered complete

All tests must run on an isolated local Yaci ledger and bind to exact commit SHA, script hashes, transaction hashes, UTxO references and evidence digest.

### Carrier controls
- authentic carrier marker + active datum accepted;
- marker absent, wrong policy/name, wrong datum version, duplicate marker/reference input rejected;
- fake output at carrier address without marker rejected;
- carrier spend/update attempt rejected;
- wrong network/profile or wrong canonical ticket policy initialization rejected or fail-closed.

### Issue controls
- canonical ticket + exact receipt + Counter + Treasury + Prize + B1 reservation in one transaction passes;
- caller-controlled ticket policy fails;
- canonical ticket without receipt fails;
- receipt without canonical ticket mint fails;
- mismatched ticket/receipt names fail;
- wrong or duplicate receipt quantity fails;
- missing/duplicate carrier reference input fails;
- receipt cannot be minted again for an old serial after its prior receipt was burned.

### Lifecycle controls
- authentic Pending EXPIRE passes and burns exactly its receipt;
- authentic Revealed Loss EXPIRE passes and preserves the existing accounting semantics;
- forged Prize datum without receipt fails in PrizeValidator and B1;
- missing receipt, wrong receipt policy, wrong receipt name, quantity 0/2 and mismatched ticket datum fail explicitly;
- a ticket NFT held by the owner remains untouched by EXPIRE;
- a ticket NFT voluntarily burned before EXPIRE does not prevent EXPIRE;
- a receipt burn attempted through SyncBeacon, Reveal or Claim is rejected;
- replay using the same ticket identity after successful EXPIRE fails because the receipt was closed and cannot be reminted;
- one ticket's EXPIRE cannot release another ticket's reserve/liability.

The negative controls must fail for the intended identity/receipt guard, not because the provider, builder, fixture or unrelated validator failed.

## 7. Script identity, size and migration implications

This candidate changes on-chain topology. It therefore changes one or more of:

- PrizeValidator parameters and script hash;
- B1PrizePool parameters and script hash;
- canonical MintPolicy behavior and policy ID if its parameter list or code changes;
- an additional receipt minting policy and receipt asset identity;
- Issue/EXPIRE transaction size, execution units, minimum-ADA requirements and witness/reference-script inputs;
- deployment ordering and initial carrier state.

No existing Preprod script address, policy ID, UTxO or token is migrated by this proposal. The migration plan must identify old and new script hashes, old and new asset IDs, treatment of already-issued tickets and liabilities, and an explicit cutover/rollback policy. Do not claim compatibility merely because the Plutus datum constructor remains unchanged.

## 8. Open decisions / blockers

1. Confirm the exact serial-name encoding and the maximum valid serial range before using it in receipt policy logic.
2. Decide whether a separate receipt policy is acceptable given added minting complexity, transaction size and min-ADA.
3. Freeze the carrier initializer authority and immutable schema.
4. Define how already-issued tickets under the current topology are handled; do not assume they can acquire receipts retroactively.
5. Decide whether voluntary burn before Claim forfeits the ability to Claim, while confirming that it never blocks permissionless EXPIRE. The current source establishes owner-NFT input for Claim and exact burn permission, but does not fully specify this combined lifecycle case.
6. Review receipt burn authorization against all Prize actions and Pool actions to ensure the receipt cannot be consumed independently of the intended EXPIRE transition.

Until these decisions and tests are complete, Issues #53 and #54 remain open and PR #52 remains Draft.

## 9. Current evidence snapshot

As of the time of this design note:

- Issue #54: local-Yaci B1 TicketIssued caller-policy acceptance is already reproduced.
- Issue #53: EXPIRE identity risk is source-derived; the no-ticket test harness was repaired to use a unique asset identity and assert the exact Prize input's assets.
- ESM setup now scopes `audit/agent-a` as an ES module.
- The updated B1 local-Yaci run #40 is still compiling Plutus; no new Yaci result is claimed.
- No validator, MintPolicy, datum ABI, V3 code, Reveal semantics, 500× rule, Preprod or Mainnet state was changed.

**Disposition:** design candidate for review only. Do not implement the carrier/receipt topology until the open decisions, Plutus feasibility, script-hash graph and migration plan are independently reviewed.
