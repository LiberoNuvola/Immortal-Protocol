/**
 * Agent A — parallel/counterfeit Counter UTxO characterization.
 * LOCAL YACI ONLY. Uses two public outputs at the canonical Counter script address.
 *
 * The wallet creates two Counter-address outputs without running the spending
 * validator: an anchor datum and a candidate forged datum. The probe then
 * spends only the forged datum using CounterValidator and leaves the anchor
 * unspent. This checks whether the script address itself authenticates a
 * unique Counter instance (it should not be assumed to do so).
 *
 * No MintPolicy, ticket asset, PrizeDatum, Treasury or B1 Pool is involved.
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
const ANCHOR_SERIAL = 777n
const FORGED_SERIAL = 5n
const FORGED_NEXT = 6n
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

const seedTx = await lucid.newTx()
  .pay.ToContract(
    counterAddress,
    { kind: 'inline', value: Data.to(ANCHOR_SERIAL) },
    { lovelace: COUNTER_ADA },
  )
  .pay.ToContract(
    counterAddress,
    { kind: 'inline', value: Data.to(FORGED_SERIAL) },
    { lovelace: COUNTER_ADA },
  )
  .addSigner(address)
  .complete({ localUPLCEval: false })
const seedSigned = await seedTx.sign.withWallet().complete({ localUPLCEval: false })
const seedHash = await seedSigned.submit()
await lucid.awaitTx(seedHash)

const seeded = await lucid.utxosAt(counterAddress)
const anchor = seeded.find((utxo: UTxO) =>
  utxo.txHash === seedHash && utxo.datum === Data.to(ANCHOR_SERIAL),
)
const forged = seeded.find((utxo: UTxO) =>
  utxo.txHash === seedHash && utxo.datum === Data.to(FORGED_SERIAL),
)
if (!anchor || !forged) {
  throw new Error('Did not observe both parallel Counter-address outputs after seed transaction')
}

const anchorReference = anchor.txHash + '#' + anchor.outputIndex
const forgedReference = forged.txHash + '#' + forged.outputIndex
const forgedInputValue = Object.fromEntries(
  Object.entries(forged.assets).map(([unit, quantity]) => [unit, quantity.toString()]),
)

let stage = 'build'
let spendHash: string | null = null
let errorText: string | null = null
try {
  const spendTx = await lucid.newTx()
    .collectFrom([forged], Data.void())
    .attach.SpendingValidator(counterValidator)
    .pay.ToContract(
      counterAddress,
      { kind: 'inline', value: Data.to(FORGED_NEXT) },
      forged.assets,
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
const anchorStillUnspent = after.some((utxo: UTxO) =>
  utxo.txHash === anchor.txHash && utxo.outputIndex === anchor.outputIndex,
)
const forgedStillUnspent = after.some((utxo: UTxO) =>
  utxo.txHash === forged.txHash && utxo.outputIndex === forged.outputIndex,
)
const forgedContinuation = spendHash
  ? after.find((utxo: UTxO) => utxo.txHash === spendHash && utxo.datum === Data.to(FORGED_NEXT))
  : undefined
const valuePreserved = forgedContinuation
  ? JSON.stringify(Object.fromEntries(Object.entries(forgedContinuation.assets).map(([u,q])=>[u,q.toString()]).sort())) ===
    JSON.stringify(forgedInputValue)
  : false
const ledgerAccepted = Boolean(forgedContinuation) && !forgedStillUnspent
const classification = ledgerAccepted && anchorStillUnspent && valuePreserved
  ? 'LEDGER_ACCEPTED_PARALLEL_COUNTER_UTXO_WHILE_ANCHOR_REMAINED_UNSPENT'
  : spendHash && !forgedContinuation
    ? 'SUBMITTED_BUT_FORGED_COUNTER_CONTINUATION_NOT_OBSERVED'
    : stage === 'build' || stage === 'sign'
      ? 'PRE_SUBMISSION_INFRASTRUCTURE_OR_BUILDER_FAILURE'
      : 'LEDGER_REJECTED_OR_NOT_CONFIRMED'

mkdirSync(OUT, { recursive: true })
const evidence = {
  schema: 'AGENT-A-PARALLEL-COUNTER-UTXO-v0.1',
  environment: 'local-yaci-devnet-only',
  networkProvider: API,
  classification,
  setup: {
    txHash: seedHash,
    outputsAtSamePublicCounterAddress: 2,
    anchor: {
      reference: anchorReference,
      datum: ANCHOR_SERIAL.toString(),
    },
    forgedCandidate: {
      reference: forgedReference,
      datum: FORGED_SERIAL.toString(),
      noMintPolicy: true,
      noMintAssets: true,
    },
  },
  attemptedSpend: {
    txHash: spendHash,
    stage,
    error: errorText,
    input: forgedReference,
    currentDatum: FORGED_SERIAL.toString(),
    nextDatum: FORGED_NEXT.toString(),
    mintAssetsOperationCalled: false,
    mintPolicyAttached: false,
    ticketAssetMinted: false,
    prizeDatumOutputCreated: false,
    treasuryInputOrReceipt: false,
    b1PoolInput: false,
  },
  observed: {
    ledgerAccepted,
    forgedInputStillUnspent: forgedStillUnspent,
    forgedContinuationFound: Boolean(forgedContinuation),
    forgedContinuationReference: forgedContinuation
      ? forgedContinuation.txHash + '#' + forgedContinuation.outputIndex
      : null,
    forgedContinuationDatumMatchesNPlusOne: Boolean(forgedContinuation?.datum === Data.to(FORGED_NEXT)),
    forgedCounterValuePreserved: valuePreserved,
    anchorStillUnspent,
    remainingCounterAddressUtxos: after.map((utxo: UTxO) => ({
      reference: utxo.txHash + '#' + utxo.outputIndex,
      datum: utxo.datum ?? null,
      assets: Object.fromEntries(Object.entries(utxo.assets).map(([u,q])=>[u,q.toString()])),
    })),
  },
  scope: 'Parallel public Counter-address UTxOs and isolated CounterValidator spending only; does not execute canonical MintPolicy sale path',
  authorizationBoundary: 'Local Yaci only; no Preprod/Mainnet transactions or deployment',
}
writeFileSync(OUT + '/parallel-counter-utxo.json', JSON.stringify(evidence, null, 2))
console.log(JSON.stringify({ event: 'AGENT_A_PARALLEL_COUNTER_UTXO_EVIDENCE', ...evidence }, null, 2))

// Both acceptance and rejection are valid characterization outcomes.
// Only failures before evidence construction abort the script.
