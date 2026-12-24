/**
 * Real Yaci/Cardano EXPIRE realization trace.
 *
 * C3 target:
 *   expired Pending PrizeDatum + B1PrizePool
 *     -> atomic EXPIRE
 *     -> PrizeDatum consumed (no continuing PrizeValidator output)
 *     -> pool reserve/count released exactly once
 *     -> ticket NFT remains independently held by its owner
 *
 * This is conformance evidence, not new economic policy.
 */

import {
  Constr,
  Data,
  Lucid,
  Blockfrost,
  getAddressDetails,
  scriptFromNative,
  validatorToScriptHash,
  mintingPolicyToId,
  validatorToAddress,
  type Script,
  type UTxO,
} from '@lucid-evolution/lucid'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

import { assertYaciCollateralDisjointness } from './assert-yaci-collateral-disjointness'
import { buildScriptsFromLucid } from '../../src/loadValidator'
import { createCardanoExecutionAdapter } from '../../Adapter/CARDANO/runtime/CardanoExecutionAdapter'
import {
  assertCanonicalTransitionBinding,
  type CanonicalTransitionEvidence,
} from '../../Adapter/CARDANO/observation/CanonicalTransitionEvidence'
import { defaultPrizeTable } from '../../src/gameRules'

const API = 'http://127.0.0.1:8080/api/v1'

const PRICE_USDM = 100n
const TOTAL_LIQUIDITY_USDM = 100_000n
const TICKET_NAME_HEX = '52462d5245414c2d455850495245'
const ORACLE_STATE_POLICY_ID = '00'.repeat(28)
const ORACLE_STATE_TOKEN_NAME_HEX = '4f5241434c45' // ORACLE
const MAINCHAIN_REF = new Uint8Array(32)
const GAME_VERSION = new TextEncoder().encode('V1')

function c(index: number, fields: any[] = []): any {
  return new Constr(index, fields)
}

function hashJson(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v))
    .digest('hex')
}

function ref(u: UTxO): string {
  return u.txHash + '#' + u.outputIndex
}

type NativeScript = { type: 'sig'; keyHash: string } | {
  type: 'all'
  scripts: NativeScript[]
}

function nativePolicy(keyHash: string): Script {
  return scriptFromNative({
    type: 'all',
    scripts: [{ type: 'sig', keyHash }],
  } as NativeScript)
}

function datumFields(utxo: UTxO): any[] {
  const raw = utxo.datum
  if (!raw) throw new Error('UTxO datum missing')
  const parsed = Data.from(raw) as any
  if (!parsed || !Array.isArray(parsed.fields)) {
    throw new Error('UTxO datum fields unavailable')
  }
  return parsed.fields
}

function bigintField(fields: any[], index: number): bigint {
  const value = fields[index]
  const candidate =
    typeof value === 'bigint'
      ? value
      : value && typeof value === 'object' && value.int !== undefined
        ? BigInt(value.int)
        : null
  if (candidate === null) throw new Error('datum integer field missing: ' + index)
  return candidate
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor<T>(
  fn: () => Promise<T>,
  predicate: (value: T) => boolean,
  label: string,
): Promise<T> {
  for (let i = 0; i < 30; i += 1) {
    const value = await fn()
    if (predicate(value)) return value
    await wait(1000)
  }
  throw new Error('Timed out waiting for ' + label)
}

function poolDatum(
  prizeHash: string,
  liquidity: bigint,
  reserve: bigint,
  count: bigint,
  liabilities: bigint,
): any {
  return c(0, [
    liquidity,
    liabilities,
    reserve,
    count,
    0n,
    10_000n,
    0n,
    prizeHash,
  ])
}

function prizeDatum(
  ticketPolicyId: string,
  prizePoolHash: string,
  issuedAt: bigint,
  expiresAt: bigint,
): any {
  return c(0, [
    ticketPolicyId,
    TICKET_NAME_HEX,
    '22'.repeat(32),
    PRICE_USDM,
    '33'.repeat(32),
    '5641',
    1n,
    0n,
    '',
    '',
    c(0),
    '',
    0n,
    c(0, [0n, 0n, '00'.repeat(32), '5641']),
    c(0),
    '',
    '44'.repeat(32),
    '55'.repeat(32),
    prizePoolHash,
    issuedAt,
    expiresAt,
    0n,
    0n,
  ])
}

const wallet = JSON.parse(
  readFileSync('/tmp/immortal-yaci-test-wallet.json', 'utf8'),
)

const provider = new Blockfrost(API, '')
const clusterResponse = await fetch('http://127.0.0.1:10000/local-cluster/api/admin/devnet')
if (!clusterResponse.ok) {
  throw new Error('Yaci cluster-info query failed: ' + clusterResponse.status)
}
const clusterInfo = await clusterResponse.json() as { slotLength?: number }
const genesisPath = `${process.env.HOME}/.yaci-cli/local-clusters/default/node/genesis/shelley-genesis.json`
const shelleyGenesis = JSON.parse(readFileSync(genesisPath, 'utf8')) as { systemStart?: string }
const zeroTime = Date.parse(String(shelleyGenesis.systemStart ?? ''))
const slotLengthMs = Number(clusterInfo.slotLength) * 1000
if (!Number.isSafeInteger(zeroTime) || !Number.isFinite(slotLengthMs) || slotLengthMs <= 0) {
  throw new Error('Invalid Yaci slot mapping: systemStart or slotLength is missing')
}
const slotConfig = { zeroTime, zeroSlot: 0, slotLength: slotLengthMs }
const lucid = await Lucid(provider, 'Custom', { slotConfig })

if (typeof wallet.seed !== 'string' || typeof wallet.address !== 'string') {
  throw new Error('test wallet file is missing its seed or expected address')
}
lucid.selectWallet.fromSeed(wallet.seed)

const address = await lucid.wallet().address()
if (address !== wallet.address) {
  throw new Error('local test wallet address does not match the generated wallet manifest')
}
const details = getAddressDetails(address)
const keyHash = details.paymentCredential?.hash
if (!keyHash) throw new Error('test wallet has no payment key hash')

const testPolicy = nativePolicy(keyHash)
const testPolicyId = mintingPolicyToId(testPolicy)
const lucidCompat = {
  ...lucid,
  utils: {
    validatorToScriptHash,
    mintingPolicyToId,
    validatorToAddress: (script: Script) => validatorToAddress('Preprod', script),
  },
}
const poolTokenNameHex = '504f4f4c'
const liquidityTokenNameHex = '5553444d'
const poolUnit = testPolicyId + poolTokenNameHex
const liquidityUnit = testPolicyId + liquidityTokenNameHex
const ticketUnit = testPolicyId + TICKET_NAME_HEX

const scripts = buildScriptsFromLucid(
  lucidCompat,
  defaultPrizeTable,
  keyHash,
  ORACLE_STATE_POLICY_ID,
  ORACLE_STATE_TOKEN_NAME_HEX,
  testPolicyId,
  poolTokenNameHex,
)

if (!scripts.prizeAddress || !scripts.b1PrizePoolAddress) {
  throw new Error('failed to derive Prize/B1PrizePool addresses')
}

const now = BigInt(Date.now())
const earliestIssuedAt = BigInt(zeroTime) + 60_000n
const candidateIssuedAt = now - 600_000n
const issuedAt = candidateIssuedAt > earliestIssuedAt ? candidateIssuedAt : earliestIssuedAt
const expiresAt = issuedAt + 300_000n
if (expiresAt >= now - 60_000n) {
  throw new Error('Insufficient elapsed Yaci devnet time for a safely expired fixture')
}
console.log(JSON.stringify({
  expirationWindow: {
    systemStart: shelleyGenesis.systemStart,
    issuedAt: Number(issuedAt),
    expiresAt: Number(expiresAt),
    now: Number(now),
  },
}, null, 2))

const prePrizeDatum = prizeDatum(
  testPolicyId,
  scripts.b1PrizePoolHash,
  issuedAt,
  expiresAt,
)

const prePoolDatum = poolDatum(
  scripts.prizeHash,
  TOTAL_LIQUIDITY_USDM,
  PRICE_USDM,
  1n,
  0n,
)

const postPoolDatum = poolDatum(
  scripts.prizeHash,
  TOTAL_LIQUIDITY_USDM,
  0n,
  0n,
  0n,
)

const bootstrap = await lucid
  .newTx()
  .mintAssets(
    {
      [poolUnit]: 1n,
      [liquidityUnit]: TOTAL_LIQUIDITY_USDM,
      [ticketUnit]: 1n,
    },
    Data.void(),
  )
  .attach.MintingPolicy(testPolicy)
  .pay.ToContract(
    scripts.b1PrizePoolAddress,
    { kind: 'inline', value: Data.to(prePoolDatum) },
    {
      lovelace: 5_000_000n,
      [poolUnit]: 1n,
      [liquidityUnit]: TOTAL_LIQUIDITY_USDM,
    },
  )
  .pay.ToContract(
    scripts.prizeAddress,
    { kind: 'inline', value: Data.to(prePrizeDatum) },
    { lovelace: 3_000_000n },
  )
  .pay.ToAddress(address, { [ticketUnit]: 1n })
  .addSigner(address)
  .complete()

const bootstrapSigned = await bootstrap.sign.withWallet().complete()
const bootstrapHash = await bootstrapSigned.submit()
await lucid.awaitTx(bootstrapHash)

const prizeUtxos = await waitFor(
  () => lucid.utxosAt(scripts.prizeAddress as string),
  (xs) => xs.some((u) => u.assets.lovelace === 3_000_000n),
  'bootstrapped expired Prize UTxO',
)
const poolUtxos = await waitFor(
  () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
  (xs) => xs.some((u) => u.assets[poolUnit] === 1n),
  'bootstrapped B1PrizePool UTxO',
)
const walletUtxos = await lucid.utxosAt(address)
if (!walletUtxos.some((u) => u.assets[ticketUnit] === 1n)) {
  throw new Error('ticket NFT was not delivered to the holder')
}

const prizeUtxo = prizeUtxos.find((u) => u.assets.lovelace === 3_000_000n) as UTxO
const poolUtxo = poolUtxos.find((u) => u.assets[poolUnit] === 1n) as UTxO

const nonLovelacePrizeAssets = Object.entries(prizeUtxo.assets).filter(
  ([unit, quantity]) => unit !== 'lovelace' && quantity !== 0n,
)
if (nonLovelacePrizeAssets.length > 0) {
  throw new Error('expired Prize UTxO unexpectedly carries non-ADA assets')
}

const preStateFingerprint = hashJson({
  prizeRef: ref(prizeUtxo),
  prizeDatum: prizeUtxo.datum,
  poolRef: ref(poolUtxo),
  poolDatum: poolUtxo.datum,
})

const expireBuilder = lucid
  .newTx()
  .collectFrom([prizeUtxo], Data.to(c(3)))
  .attach.SpendingValidator(scripts.prizeValidator as Script)
  .collectFrom([poolUtxo], Data.to(c(4)))
  .attach.SpendingValidator(scripts.b1PrizePool as Script)
  .pay.ToAddress(address, {
    lovelace: prizeUtxo.assets.lovelace ?? 0n,
  })
  .pay.ToContract(
    scripts.b1PrizePoolAddress as string,
    { kind: 'inline', value: Data.to(postPoolDatum) },
    poolUtxo.assets,
  )
  .addSigner(address)
  .validFrom(Number(expiresAt))

// Keep evaluation on the authoritative Yaci/Ogmios provider, matching the
// Reveal trace. The default local Aiken evaluator must not be used as a
// substitute for the live ledger's transaction evaluation.
const evaluationAttempts: Array<Record<string, unknown>> = []
const originalFetch = globalThis.fetch
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const requestUrl = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url
  const response = await originalFetch(input, init)
  if (requestUrl.includes('/utils/txs/evaluate')) {
    const responseBody = await response.clone().text()
    const requestBody = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    const captured = {
      probe: 'YACI_TX_EVALUATION_HTTP',
      purpose: 'Expire',
      requestUrl: new URL(requestUrl).pathname,
      status: response.status,
      contentType: response.headers.get('content-type'),
      requestBody,
      responseBody,
    }
    evaluationAttempts.push(captured)
    writeFileSync(
      'audit/yaci-evidence/expire-evaluation-attempts.json',
      JSON.stringify(evaluationAttempts, null, 2),
    )
    console.log(JSON.stringify(captured))
  }
  return response
}
let expireTx: any
try {
  expireTx = await expireBuilder.complete({ localUPLCEval: false })
} finally {
  globalThis.fetch = originalFetch
  if (evaluationAttempts.length > 0) {
    writeFileSync(
      'audit/yaci-evidence/expire-evaluation-attempts.json',
      JSON.stringify(evaluationAttempts, null, 2),
    )
  }
}

let signedExpire: any = null
const executionAdapter = createCardanoExecutionAdapter({
  signTx: async (tx: unknown) => {
    signedExpire = await (tx as any).sign.withWallet().complete()
    return signedExpire
  },
  submitTx: async (signedTx: unknown) => (signedTx as any).submit(),
})
const submission = await executionAdapter.submitInfrastructure(expireTx)
const txHash = submission.transactionRef
if (!signedExpire) throw new Error('Adapter did not retain signed EXPIRE for replay evidence')
const txCbor = signedExpire.toCBOR()
await lucid.awaitTx(txHash)

const txUtxoResponse = await fetch(API + '/txs/' + txHash + '/utxos')
if (!txUtxoResponse.ok) {
  throw new Error('Yaci EXPIRE tx/utxos query failed: HTTP ' + txUtxoResponse.status)
}
const txUtxos = await txUtxoResponse.json()
const inputSeparation = assertYaciCollateralDisjointness(
  txUtxos,
  {
    spending: [ref(prizeUtxo), ref(poolUtxo)],
    reference: [],
  },
  'EXPIRE',
)

const postPoolUtxos = await waitFor(
  () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
  (xs) => xs.some((u) => u.txHash === txHash && u.assets[poolUnit] === 1n),
  'expired B1PrizePool UTxO',
)

const postPool = postPoolUtxos.find(
  (u) => u.txHash === txHash && u.assets[poolUnit] === 1n,
) as UTxO

const remainingPrizeOutputs = (await lucid.utxosAt(
  scripts.prizeAddress as string,
)).filter((u) => u.assets.lovelace === 3_000_000n)

if (remainingPrizeOutputs.length !== 0) {
  throw new Error('EXPIRE unexpectedly left a continuing Prize UTxO')
}

const postPoolFields = datumFields(postPool)
const postLiquidity = bigintField(postPoolFields, 0)
const postLiability = bigintField(postPoolFields, 1)
const postReserve = bigintField(postPoolFields, 2)
const postCount = bigintField(postPoolFields, 3)

if (postLiquidity !== TOTAL_LIQUIDITY_USDM) {
  throw new Error('EXPIRE changed total economic liquidity')
}
if (postLiability !== 0n) {
  throw new Error('EXPIRE created or preserved an unexpected liability')
}
if (postReserve !== 0n) {
  throw new Error('EXPIRE did not release the exact ticket reserve')
}
if (postCount !== 0n) {
  throw new Error('EXPIRE did not release exactly one unresolved ticket')
}

const walletAfter = await lucid.utxosAt(address)
const ticketQuantity = walletAfter.reduce(
  (sum, u) => sum + (u.assets[ticketUnit] ?? 0n),
  0n,
)
if (ticketQuantity !== 1n) {
  throw new Error('EXPIRE changed ticket NFT ownership/quantity')
}

const postStateFingerprint = hashJson({
  prizeRef: null,
  poolRef: ref(postPool),
  poolDatum: postPool.datum,
})

const actionFingerprint = hashJson({
  actionClass: 'EXPIRE',
  ticketInput: ref(prizeUtxo),
  poolInput: ref(poolUtxo),
  ticketPolicyId: testPolicyId,
  ticketNameHex: TICKET_NAME_HEX,
  priceUsdm: PRICE_USDM,
  expiresAt,
})

const evidence = {
  evidenceId: hashJson({
    fixtureId: 'C3-YACI-EXPIRE-001',
    actionFingerprint,
    preStateFingerprint,
    postStateFingerprint,
    transactionRef: txHash,
  }),
  fixtureId: 'C3-YACI-EXPIRE-001',
  actionClass: 'EXPIRE',
  protocolVersion: 'IMMORTAL-V3',
  profileVersion: 'PRE-RICH',
  adapterId: 'CARDANO-YACI',
  adapterVersion: 'yaci-devkit-0.12.0-beta5',
  environment: 'local-yaci-devnet',
  preStateFingerprint,
  postStateFingerprint,
  actionFingerprint,
  transactionRef: txHash,
}

const canonicalEvidence: CanonicalTransitionEvidence = evidence
assertCanonicalTransitionBinding(canonicalEvidence, {
  actionFingerprint,
  preStateFingerprint,
  postStateFingerprint,
  transactionRef: txHash,
})

let replayRejected = false
let replayError = ''
try {
  await signedExpire.submit()
} catch (error) {
  replayError = error instanceof Error ? error.message : String(error)
  const providerErrorCode = (error as any)?.data?.code ?? (error as any)?.code
  const providerMessage = error instanceof Error ? error.message : String(error)
  const yaciSpentInputs = /All inputs are spent\. Transaction has probably already been included/i.test(providerMessage)
  if (providerErrorCode !== 'BadInputsUTxO' && !yaciSpentInputs) {
    throw new Error('EXPIRE replay gate failed: a Cardano spent-input rejection was not demonstrated', { cause: error })
  }
  replayRejected = true
}
if (!replayRejected) {
  throw new Error('stale/duplicate EXPIRE submission was unexpectedly accepted')
}

writeFileSync(
  'audit/yaci-evidence/expire-transition.json',
  JSON.stringify({
    purpose: 'real-local-cardano-economic-expire',
    bootstrapHash,
    transactionRef: txHash,
    txCbor,
    submission,
    evaluationEvidenceFile: 'expire-evaluation-attempts.json',
    transactionUtxos: txUtxos,
    inputSeparation,
    collateralInputs: inputSeparation.collateralReferences,
    action: {
      actionClass: 'EXPIRE',
      priceUsdm: PRICE_USDM.toString(),
      expiresAt: expiresAt.toString(),
    },
    preState: {
      prizeRef: ref(prizeUtxo),
      poolRef: ref(poolUtxo),
      fingerprint: preStateFingerprint,
    },
    postState: {
      prizeRef: null,
      poolRef: ref(postPool),
      fingerprint: postStateFingerprint,
    },
    accounting: {
      totalLiquidity: postLiquidity.toString(),
      pendingLiabilities: postLiability.toString(),
      unresolvedReserve: postReserve.toString(),
      unresolvedTicketCount: postCount.toString(),
      ticketNftQuantity: ticketQuantity.toString(),
    },
    consumedUtxos: [ref(prizeUtxo), ref(poolUtxo)],
    producedUtxos: [ref(postPool)],
    canonicalEvidence,
    replay: {
      rejected: replayRejected,
      error: replayError,
    },
  }, null, 2),
)

console.log(JSON.stringify({
  transactionRef: txHash,
  bootstrapHash,
  consumedUtxos: [ref(prizeUtxo), ref(poolUtxo)],
  producedUtxos: [ref(postPool)],
  ticketNftQuantity: ticketQuantity.toString(),
  replayRejected,
}, null, 2))
