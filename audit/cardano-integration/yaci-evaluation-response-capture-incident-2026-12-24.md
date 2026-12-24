# Yaci evaluation response capture — incident record (2026-12-24)

## Run under review

- Workflow: IMMORTAL Cardano Integration Lab
- Run: [#3074](https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/51530694443)
- Tested head: `d03022ebec266cdca5aa5ebcd51afd51eff76238` (PR #63)
- Job: `devnet-integration` (job ID `159256062029`)
- Conclusion: `failure`

## Verified execution boundary

The following steps completed successfully:

1. Fresh Plutus validator artifacts were generated and their hashes recorded.
2. The pinned Yaci DevKit `0.12.0-beta5` was installed.
3. Yaci timing-capture tests passed.
4. The isolated local Cardano devnet started and Yaci Store became ready.
5. The CI development wallet was derived.
6. Timing was captured through the non-invasive Yaci Admin API.
7. A real local-devnet ledger smoke transaction was submitted and confirmed.
8. Lucid Evolution's cost-model compatibility probe passed, including the Plutus V2 vector length of 332.

The run then failed in **Execute V3 carrier against native Cardano ledger**, inside Lucid transaction completion. The observed error was:

```text
EvaluatorError: Cannot use 'in' operator to search for 'EvaluationResult' in undefined
@lucid-evolution/provider/dist/index.js:529
```

The failure occurred during `.complete({ localUPLCEval: false })`, before signing or submission. The Reveal, FundTreasury, Expire, P2.8 materialization, UTxO conformance and later gates were skipped.

## Evidence artifact inspection

- Artifact: `immortal-cardano-lab-evidence`
- Artifact ID: `17745548822`
- ZIP SHA-256: `26dcdc4551d2f6e229fbd029089202e619f4cba7ac56df8d2251fb2605eb9f57`
- The ZIP contains 11 files, including `yaci.log`, raw cluster timing, source metadata, ledger smoke output and hashes.
- The captured `yaci.log` contains no Scalus evaluator failure detail or HTTP response body.
- The ZIP does **not** contain `yaci-evaluation-http-captures.jsonl`, because the diagnostic observer from PR #64 was not present on the tested PR #63 head.

## Classification

`HARNESS_OR_PROVIDER_EVALUATION_INTERFACE_FAILURE — UNDERLYING SCALUS REASON UNKNOWN`

This run is not evidence of a Plutus validator rejection, a Cardano ledger rejection, or a V3 transaction acceptance. No carrier transaction was signed or submitted. The repeated Lucid TypeError is consistent with the previously source-reconciled response-shape mismatch, but this run does not expose the original Scalus failure.

## Next controlled experiment

PR [#64](https://github.com/LiberoNuvola/Immortal-Protocol/pull/64) now targets `main` and carries PR #63's verified Yaci timing fix together with the narrowly scoped fetch observer. On its next Integration Lab run, the observer must capture only the response to `POST /utils/txs/evaluate/utxos`, preserve status/body/content type/byte count/SHA-256, avoid recording request CBOR or wallet data, and return the original Response unchanged to Lucid.

Do not change Plutus V3 semantics, the validator, datum/redeemer behavior, or protocol economics as part of this diagnostic. Inspect the captured Yaci `TxErrorResponse` and nested `EvaluationFailure` before deciding whether the next correction belongs in the provider adapter, Yaci/Scalus setup, or the transaction fixture.

No Preprod/Mainnet transaction, restore, host registration, signing, or deployment was performed.
