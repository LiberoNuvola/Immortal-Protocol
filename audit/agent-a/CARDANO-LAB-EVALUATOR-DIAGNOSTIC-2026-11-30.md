# Cardano Integration Lab evaluator diagnostic — 30 November 2026

## Scope

This note records the CI-side failure observed in the local-Yaci Integration Lab. It is an infrastructure diagnosis, not a Plutus V3 audit result and not evidence of a ledger acceptance or rejection.

## Failed run

- Workflow: IMMORTAL Cardano Integration Lab, run #2852
- Run URL: https://github.com/LiberoNuvola/Immortal-Protocol/actions/runs/46339140393
- Tested PR head: `0314727f5ada4133309066bcaf02a28ae288fc5f`
- Environment: ephemeral Yaci DevKit `0.12.0-beta5`, Node `22.23.5`
- Completed before failure: fresh Plutus artifact compilation, artifact binding, Yaci startup and synchronization, wallet funding, ledger smoke, Lucid Evolution protocol/cost-model probe.
- Yaci reported: `Yaci Store tx evaluator mode: scalus`; the Store reached chain tip (indexer height 1827, node height 1827, lag 0).

## Observed failure

The step `Execute V3 carrier against native Cardano ledger` failed before a ledger result was emitted:

```text
EvaluatorError: Cannot use 'in' operator to search for 'EvaluationResult' in undefined
    at evaluatorError (.../@lucid-evolution/lucid/src/tx-builder/internal/CompleteTxBuilder.ts:792:3)
    at wrapEvaluatorCause (.../CompleteTxBuilder.ts:1767:7)
    ...
    at evaluate (.../@lucid-evolution/provider/dist/index.js:529:32)
    at Blockfrost.evaluateTx (.../@lucid-evolution/provider/dist/index.js:536:58)
```

The V3 probe emitted no transaction hash and no `V3_CARRIER_LEDGER_ACCEPTED` result. The workflow subsequently skipped Reveal, FundTreasury, EXPIRE, P2.8 and later gates.

## Classification

**CI provider/evaluator integration failure; V3 ledger behavior UNQUALIFIED.**

The exception is raised in the Lucid Evolution provider-side evaluator path. The run did not demonstrate a V3 validator rejection, a ledger rejection, or a V3 protocol defect. The default Yaci `scalus` evaluator mode is a configuration difference worth testing against the explicit Ogmios setup already used by the B1 Yaci workflow, but the observed log alone does not prove that it is the only cause.

## Workflow-only mitigation under test

The Cardano Lab workflow now:
1. waits for the initial Yaci Store;
2. stops the Store;
3. starts Ogmios through the Yaci admin endpoint;
4. confirms the Ogmios endpoint is listening on port 1337;
5. restarts Yaci Store;
6. requires `store.submit.tx-evaluator-mode=ogmios`;
7. records the evaluator mode and configured Ogmios URL in the evidence directory.

No change was made to `v3-carrier-ledger-probe.mts`, V3 validator source, V3 parameters, or V3 transaction semantics.

## Qualification required

A new exact-head Integration Lab run must prove all of the following:
- the evaluator mode is actually `ogmios` in the restarted Store;
- Lucid Evolution transaction completion returns a valid evaluation result;
- the V3 carrier transaction is submitted and its ledger outcome is recorded;
- subsequent independent Reveal, FundTreasury and EXPIRE steps are not silently skipped due to evaluator setup.

Until that run completes, the mitigation is a hypothesis under test, not a verified fix.

## Boundaries

- Local ephemeral Yaci only.
- No Preprod or Mainnet transaction.
- No changes to Plutus V3, Reveal semantics, or the canonical 500× multiplier.
- No deployment or release authorization.
