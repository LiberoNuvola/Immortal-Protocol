/**
 * Agent A — CounterValidator permissionless increment characterization.
 * LOCAL YACI ONLY. Uses a fresh synthetic Counter UTxO and the active Plutus V2 script.
 *
 * The spend transaction contains:
 *   - one Counter input with inline datum 5
 *   - one Counter continuation with inline datum 6
 *   - no mint operation / no MintPolicy
 *   - no ticket, PrizeDatum, Treasury or B1 Pool input
 *
 * This is a characterization probe, not a production exploit or deployment.
 */
import {
  Blockfrost,
  Data,
  Lucid,
  validatorToAddress,
  type Script,
  type UTxO,
} from '@lucid-evolution/lucid'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { counterValidator as rawCounterValidator } from '../../src/loadValidator'

const API = 'http://127.0.0.1:8080/api/v1'
const OUT = 'audit/yaci-evidence'
const INITIAL_SERIAL = 5n
const NEXT_SERIAL = 6n
const COUNTER_ADA = 10_000_000n
const SEED = 'test test test test test test test test test test test test test test test test test test test test test test test sauce'

const wallet = JSON.parse(readFileSync('/tmp/immortal-yaci-test-wallet.json', 'utf8')) as {
  purpose?: string
  address?: string
  seed?: string
}
if (
  wallet.purpose !== 'ephemeral-local-devnet-only' ||
  wallet.seed !== SEED ||
  !wallet.address?.startsWith('addr_test1')
) {
  throw new Error('Missing or unexpected ephemeral local-Yaci wallet manifest')
}

const tip = await (await fetch(API + '/blocks/latest')).json() as { slot: number; time: number }
if (!Number.isSafeInteger(tip.slot) || !Number.isSafeInteger(tip.time)) {
  throw new Error('Yaci latest block missing slot/time')
}

const provider = new Blockfrost(API, '') as Blockfrost & {
  evaluateTx: (tx: string, additionalUTxOs?: any[]) => Promise<any[]>
}

const margin = (n: number) => Number((BigInt(n) * 10_100n + 9_999n) / 10_000n)
provider.evaluateTx = async (tx: string) => {
  const cbor = tx.replace(/^0x/i, '')
  const response = await fetch(API + '/utils/txs/evaluate/utxos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cbor }),
  })
  const raw = await response.text()
  let parsed: any
  try { parsed = JSON.parse(raw) } catch { parsed = { message: raw } }
  if (!response.ok || parsed.fault || !parsed.result?.EvaluationResult) {
    throw new Error('Yaci evaluation failed HTTP ' + response.status + ': ' + raw.slice(0, 1800))
  }
  return Object.entries(parsed.result.EvaluationResult).map(([pointer, result]: [string, any]) => {
    const [redeemer_tag, index] = pointer.split(':')
    return {
      redeemer_tag,
      redeemer_index: Number(index),
      ex_units: {
        mem: margin(Number(result.memory)),
        steps: margin(Number(result.steps)),
      },
    }
  })
}

const lucid = await Lucid(provider, 'Preprod', {
  slotConfig: { zeroTime: tip.time * 1000, zeroSlot: tip.slot, slotLength: 1000 },
})
lucid.selectWallet.fromSeed(wallet.seed)
const address = await lucid.wallet().address()
if (address !== wallet.address) throw new Error('Derived wallet differs from Yaci wallet manifest')

const counterValidator = rawCounterValidator as unknown as Script
const counterAddress = validatorToAddress('Preprod', counterValidator)
const existing = await lucid.utxosAt(counterAddress)
if (existing.length !== 0) {
  throw new Error('Expected a fresh local-Yaci Counter address; found ' + existing.length + ' pre-existing UTxOs')
}

const initialDatum = Data.to(INITIAL_SERIAL)
const initialTx = await lucid.newTx()
  .pay.ToContract(counterAddress, { kind: 'inline', value: initialDatum }, { lovelace: COUNTER_ADA })
  .addSigner(address)
  .complete({ localUPLCEval: false })
const initialSigned = await initialTx.sign.withWallet().complete({ localUPLCEval: false })
const initialHash = await initialSigned.submit()
await lucid.awaitTx(initialHash)

const counterUtxos = await lucid.utxosAt(counterAddress)
const counterInput = counterUtxos.find((utxo: UTxO) =>
  utxo.txHash === initialHash && utxo.datum === initialDatum,
)
if (!counterInput) throw new Error('Fresh Counter UTxO with datum n was not indexed')

const inputAssets = Object.fromEntries(
  Object.entries(counterInput.assets).map(([unit, quantity]) => [unit, quantity.toString()]),
)
let stage = 'build'
let spendHash: string | null = null
let errorText: string | null = null

try {
  const spendTx = await lucid.newTx()
    .collectFrom([counterInput], Data.void())
    .attach.SpendingValidator(counterValidator)
    .pay.ToContract(
      counterAddress,
      { kind: 'inline', value: Data.to(NEXT_SERIAL) },
      counterInput.assets,
    )
    .addSigner(address)
    .complete({ localUPLCEval: false })

  stage = 'sign'
  const spendSigned = await spendTx.sign.withWallet().complete({ localUPLCEval: false })
  stage = 'submit'
  spendHash = await spendSigned.submit()
  stage = 'confirm'
  await lucid.awaitTx(spendHash)
} catch (error) {
  errorText = error instanceof Error ? error.message : String(error)
}

const after = await lucid.utxosAt(counterAddress)
const continuation = spendHash
  ? after.find((utxo: UTxO) => utxo.txHash === spendHash && utxo.datum === Data.to(NEXT_SERIAL))
  : undefined
const originalStillUnspent = after.some((utxo: UTxO) =>
  utxo.txHash === counterInput.txHash && utxo.outputIndex === counterInput.outputIndex,
)
const valuePreserved = continuation
  ? JSON.stringify(Object.fromEntries(Object.entries(continuation.assets).map(([u,q])=>[u,q.toString()]).sort())) ===
    JSON.stringify(inputAssets)
  : false
const accepted = Boolean(continuation) && !originalStillUnspent
const classification = accepted && valuePreserved
  ? 'LEDGER_ACCEPTED_COUNTER_ONLY_INCREMENT'
  : spendHash && !continuation
    ? 'SUBMITTED_BUT_COUNTER_CONTINUATION_NOT_OBSERVED'
    : stage === 'build' || stage === 'sign'
      ? 'PRE_SUBMISSION_INFRASTRUCTURE_OR_BUILDER_FAILURE'
      : 'LEDGER_REJECTED_OR_NOT_CONFIRMED'

mkdirSync(OUT, { recursive: true })
const evidence = {
  schema: 'AGENT-A-COUNTER-ONLY-INCREMENT-v0.1',
  environment: 'local-yaci-devnet-only',
  networkProvider: API,
  classification,
  initialCounter: {
    txHash: initialHash,
    outputReference: counterInput.txHash + '#' + counterInput.outputIndex,
    datum: INITIAL_SERIAL.toString(),
    value: inputAssets,
  },
  attemptedSpend: {
    txHash: spendHash,
    stage,
    error: errorText,
    currentDatum: INITIAL_SERIAL.toString(),
    nextDatum: NEXT_SERIAL.toString(),
    mintAssetsOperationCalled: false,
    mintPolicyAttached: false,
    ticketAssetMinted: false,
    prizeDatumOutputCreated: false,
    treasuryInputOrReceipt: false,
    b1PoolInput: false,
  },
  observed: {
    continuationFound: Boolean(continuation),
    continuationReference: continuation ? continuation.txHash + '#' + continuation.outputIndex : null,
    continuationDatumMatchesNPlusOne: Boolean(continuation?.datum === Data.to(NEXT_SERIAL)),
    fullCounterValuePreserved: valuePreserved,
    originalInputStillUnspent: originalStillUnspent,
  },
  scope: 'CounterValidator spend path only; synthetic local Counter UTxO; no canonical Issue path',
  authorizationBoundary: 'No Preprod/Mainnet transaction or deployment was made',
}
writeFileSync(OUT + '/counter-only-increment.json', JSON.stringify(evidence, null, 2))
console.log(JSON.stringify({ event: 'AGENT_A_COUNTER_ONLY_INCREMENT_EVIDENCE', ...evidence }, null, 2))

// Both acceptance and rejection are valid characterization outcomes.
// Only failures before evidence construction abort the script.
