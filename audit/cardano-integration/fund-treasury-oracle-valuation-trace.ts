/**
 * RT-1.5 — real Yaci FundTreasury / canonical Oracle valuation trace.
 *
 * This trace is intentionally separate from Reveal:
 * B1 FundTreasury is the validator path that invokes Economic.poolUsdmValue.
 *
 * Evidence target:
 *   Pool input
 *     + authenticated Oracle reference input
 *     -> FundTreasury
 *     -> continuing Pool output whose ppTotalLiquidity equals the
 *        validator's canonical Economic.poolUsdmValue of that output.
 *
 * The pool is ADA-only (apart from the singleton NFT) so one Oracle State
 * reference UTxO is sufficient: it prices ADA and the pool singleton is
 * removed before valuation.
 *
 * This is real local-Yaci ledger evidence, not a pure TypeScript mirror.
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
import { assertExecutableLiquidityMatchesAuthenticatedPool, type ExecutableLiquidityObservation } from '../../Adapter/CARDANO/observation/ExecutableLiquidityObservation'

const API = 'http://127.0.0.1:8080/api/v1'

const ORACLE_STATE_TOKEN_NAME_HEX = '4f5241434c45' // ORACLE
const POOL_TOKEN_NAME_HEX = '504f4f4c' // POOL
const ADA_PRICE_USDM_SUBUNITS = 80n
const MIN_UTXO_LOVELACE = 1_600_000n
const INITIAL_POOL_LOVELACE = 5_000_000n
const FUNDED_POOL_LOVELACE = 7_000_000n

function c(index: number, fields: any[] = []): any {
  return new Constr(index, fields)
}

function ref(u: UTxO): string {
  return u.txHash + '#' + u.outputIndex
}

function hashJson(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v))
    .digest('hex')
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

function expectedAdaUsdmValue(lovelace: bigint): bigint {
  const economicAda = lovelace > MIN_UTXO_LOVELACE
    ? lovelace - MIN_UTXO_LOVELACE
    : 0n
  return (economicAda * ADA_PRICE_USDM_SUBUNITS + 1_000_000n - 1n) / 1_000_000n
}

const wallet = JSON.parse(
  readFileSync('/tmp/immortal-yaci-test-wallet.json', 'utf8'),
)
const provider = new Blockfrost(API, '')

// Match Reveal's live Yaci slot mapping. The old Lucid SDK path used here
// cannot represent the current expanded PV11 cost-model shape.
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
const protocolParameters = await provider.getProtocolParameters()
console.log(JSON.stringify({
  protocolParametersCostModelLengths: Object.fromEntries(
    Object.entries(protocolParameters.costModels ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.length : typeof v]),
  ),
}, null, 2))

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
const oracleStateUnit = testPolicyId + ORACLE_STATE_TOKEN_NAME_HEX
const poolUnit = testPolicyId + POOL_TOKEN_NAME_HEX

const scripts = buildScriptsFromLucid(
  lucidCompat,
  undefined,
  keyHash,
  testPolicyId,
  ORACLE_STATE_TOKEN_NAME_HEX,
  testPolicyId,
  POOL_TOKEN_NAME_HEX,
)

if (!scripts.b1PrizePoolAddress) {
  throw new Error('failed to derive B1PrizePool address')
}

const now = BigInt(Date.now())
const epochResponse = await fetch(API + '/epochs/latest')
if (!epochResponse.ok) {
  throw new Error('Yaci latest-epoch query failed: ' + epochResponse.status)
}
const latestEpoch = await epochResponse.json() as { epoch?: number; end_time?: number }
const epochEndSeconds = Number(latestEpoch.end_time)
if (!Number.isSafeInteger(epochEndSeconds) || epochEndSeconds <= 0) {
  throw new Error('Yaci latest epoch is missing a valid end_time')
}
const requestedExpiresAt = now + 3_600_000n
const epochHorizonLimit = BigInt(epochEndSeconds) * 1000n - 120_000n
const expiresAt = requestedExpiresAt < epochHorizonLimit ? requestedExpiresAt : epochHorizonLimit
if (expiresAt - now < 120_000n) {
  throw new Error('Insufficient validity window before Yaci epoch horizon')
}
console.log(JSON.stringify({
  validityWindow: {
    epoch: latestEpoch.epoch ?? null,
    now: Number(now),
    requestedExpiresAt: Number(requestedExpiresAt),
    epochEndTime: epochEndSeconds * 1000,
    selectedExpiresAt: Number(expiresAt),
    safetyMarginMs: 120_000,
  },
}, null, 2))

// OracleDatum:
//   assetPolicy, assetName, price, timestamp, publisher
const oracleDatum = c(0, [
  '',
  '',
  ADA_PRICE_USDM_SUBUNITS,
  now,
  keyHash,
])

// B1PrizePoolDatum:
//   totalLiquidity, pendingLiabilities, unresolvedReserve,
//   unresolvedTicketCount, lockedJackpot, jackpotThreshold,
//   suspendedClasses, prizeHash
const preLiquidity = expectedAdaUsdmValue(INITIAL_POOL_LOVELACE)
const postLiquidity = expectedAdaUsdmValue(FUNDED_POOL_LOVELACE)

const prePoolDatum = c(0, [
  preLiquidity,
  0n,
  0n,
  0n,
  0n,
  10_000n,
  0n,
  scripts.prizeHash,
])

const postPoolDatum = c(0, [
  postLiquidity,
  0n,
  0n,
  0n,
  0n,
  10_000n,
  0n,
  scripts.prizeHash,
])

// Bootstrap both authenticated reference state and the Pool state.
const bootstrap = await lucid
  .newTx()
  .mintAssets(
    {
      [oracleStateUnit]: 1n,
      [poolUnit]: 1n,
    },
    Data.void(),
  )
  .attach.MintingPolicy(testPolicy)
  .pay.ToContract(
    scripts.b1PrizePoolAddress,
    { kind: 'inline', value: Data.to(prePoolDatum) },
    {
      lovelace: INITIAL_POOL_LOVELACE,
      [poolUnit]: 1n,
    },
  )
  .pay.ToAddressWithData(
    address,
    { kind: 'inline', value: Data.to(oracleDatum) },
    {
      lovelace: 2_000_000n,
      [oracleStateUnit]: 1n,
    },
  )
  .addSigner(address)
  .complete()

const bootstrapSigned = await bootstrap.sign.withWallet().complete()
const bootstrapHash = await bootstrapSigned.submit()
await lucid.awaitTx(bootstrapHash)

const poolUtxos = await waitFor(
  () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
  (xs) => xs.some((u) => u.assets[poolUnit] === 1n),
  'bootstrapped B1PrizePool UTxO',
)
const poolInput = poolUtxos.find((u) => u.assets[poolUnit] === 1n) as UTxO

const oracleUtxos = await waitFor(
  () => lucid.utxosAt(address),
  (xs) => xs.some((u) => u.assets[oracleStateUnit] === 1n),
  'bootstrapped Oracle State UTxO',
)
const oracleRef = oracleUtxos.find((u) => u.assets[oracleStateUnit] === 1n) as UTxO

if (poolInput.assets.lovelace !== INITIAL_POOL_LOVELACE) {
  throw new Error('unexpected initial Pool lovelace')
}

if (preLiquidity !== 272n || postLiquidity !== 432n) {
  throw new Error('unexpected canonical ADA valuation fixture')
}

// Economic liquidity observation is bound to the exact Pool state consumed by
// the FundTreasury transition. The amount is the authenticated datum/value
// pair used by the validator, not a second economic rule.
const poolRef = ref(poolInput)
const executableLiquidityObservation: ExecutableLiquidityObservation = {
  observationReference: 'RT-1.5-FUND-TREASURY-YACI-' + poolRef,
  observedAt: now,
  sourceInputReferences: [poolRef],
  utxos: [{
    txHash: poolInput.txHash,
    index: poolInput.outputIndex,
    usdmValue: preLiquidity,
    spendable: true,
    ringFenced: false,
  }],
  declaredUsdmLiquidity: preLiquidity,
}
assertExecutableLiquidityMatchesAuthenticatedPool(
  executableLiquidityObservation,
  poolRef,
  preLiquidity,
)

console.log(JSON.stringify({
  probe: 'ORACLE_REFERENCE_UTXO',
  reference: ref(oracleRef),
  address: oracleRef.address,
  assets: Object.fromEntries(
    Object.entries(oracleRef.assets).map(([unit, quantity]) => [unit, quantity.toString()]),
  ),
  expectedStateUnit: oracleStateUnit,
  expectedStateQuantity: String(oracleRef.assets[oracleStateUnit] ?? 0n),
  datum: oracleRef.datum ?? null,
  expectedDatum: Data.to(oracleDatum),
  datumHash: oracleRef.datumHash ?? null,
  expectedPolicyId: testPolicyId,
  expectedTokenNameHex: ORACLE_STATE_TOKEN_NAME_HEX,
  expectedPublisher: keyHash,
  expectedTimestamp: now.toString(),
}, null, 2))

const fundBuilder = lucid
  .newTx()
  .collectFrom([poolInput], Data.to(c(0)))
  .attach.SpendingValidator(scripts.b1PrizePool as Script)
  .readFrom([oracleRef])
  .pay.ToContract(
    scripts.b1PrizePoolAddress as string,
    { kind: 'inline', value: Data.to(postPoolDatum) },
    {
      lovelace: FUNDED_POOL_LOVELACE,
      [poolUnit]: 1n,
    },
  )
  .addSigner(address)
  .validFrom(Number(now))
  .validTo(Number(expiresAt))

// Use the same authoritative provider-evaluation path as the real Reveal
// trace. The default local Aiken evaluator is not evidence of Yaci ledger
// evaluation and previously failed here before any ledger submission.
// Capture the exact Yaci response; never invent or reuse execution budgets.
// Ogmios supports an additional UTxO set for evaluation when the node's
// current ledger view cannot resolve an input yet. Supply the exact Oracle
// reference output already read from Yaci Store; do not synthesize its datum,
// address, value, or reference. If Ogmios already knows this output, it must
// continue to use its ledger copy.
const oraclePolicy = testPolicyId
const oracleTokenName = ORACLE_STATE_TOKEN_NAME_HEX
const oracleValue: Record<string, Record<string, number>> = {
  ada: { lovelace: Number(oracleRef.assets.lovelace ?? 0n) },
}
for (const [unit, quantity] of Object.entries(oracleRef.assets)) {
  if (unit === 'lovelace') continue
  const policyId = unit.slice(0, 56)
  const tokenName = unit.slice(56)
  if (!policyId || !tokenName) throw new Error('Malformed Oracle reference asset unit')
  oracleValue[policyId] ??= {}
  oracleValue[policyId][tokenName] = Number(quantity)
}
if (oracleValue[oraclePolicy]?.[oracleTokenName] !== 1) {
  throw new Error('Oracle additional-UTxO fixture does not contain exactly one authenticated state token')
}
if (typeof oracleRef.datum !== 'string' || oracleRef.datum.length === 0) {
  throw new Error('Oracle reference UTxO has no inline datum CBOR')
}
const additionalOracleUtxo = [[
  {
    // Ogmios OutputReference wire shape is transaction + nested output.index.
    transaction: { id: oracleRef.txHash },
    output: { index: oracleRef.outputIndex },
  },
  {
    address: oracleRef.address,
    value: oracleValue,
    datum: oracleRef.datum,
  },
]]

const evaluationAttempts: Array<Record<string, unknown>> = []
const originalFetch = globalThis.fetch
globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const requestUrl = typeof input === 'string'
    ? input
    : input instanceof URL
      ? input.toString()
      : input.url
  let outgoingInit = init
  let requestJson: Record<string, unknown> | null = null
  if (requestUrl.includes('/utils/txs/evaluate') && typeof init?.body === 'string') {
    requestJson = JSON.parse(init.body) as Record<string, unknown>
    requestJson.additionalUtxoSet = additionalOracleUtxo
    outgoingInit = { ...init, body: JSON.stringify(requestJson) }
  }
  const response = await originalFetch(input, outgoingInit)
  if (requestUrl.includes('/utils/txs/evaluate')) {
    const responseBody = await response.clone().text()
    const captured = {
      probe: 'YACI_TX_EVALUATION_HTTP',
      purpose: 'FundTreasury',
      requestUrl: new URL(requestUrl).pathname,
      status: response.status,
      contentType: response.headers.get('content-type'),
      requestBody: requestJson,
      responseBody,
    }
    evaluationAttempts.push(captured)
    writeFileSync(
      'audit/yaci-evidence/fund-treasury-evaluation-attempts.json',
      JSON.stringify(evaluationAttempts, null, 2),
    )
    console.log(JSON.stringify({
      probe: 'YACI_TX_EVALUATION_HTTP',
      purpose: 'FundTreasury',
      requestUrl: new URL(requestUrl).pathname,
      status: response.status,
      contentType: response.headers.get('content-type'),
      requestBodyKeys: requestJson ? Object.keys(requestJson) : null,
      additionalUtxoReference: ref(oracleRef),
      additionalUtxoDatumCbor: oracleRef.datum,
      responseBody,
    }))
  }
  return response
}
let fund: any
try {
  fund = await fundBuilder.complete({ localUPLCEval: false })
} finally {
  globalThis.fetch = originalFetch
  if (evaluationAttempts.length > 0) {
    writeFileSync(
      'audit/yaci-evidence/fund-treasury-evaluation-attempts.json',
      JSON.stringify(evaluationAttempts, null, 2),
    )
  }
}

const signed = await fund.sign.withWallet().complete()
const txCbor = signed.toCBOR()
const txHash = await signed.submit()
await lucid.awaitTx(txHash)

let duplicateSubmissionRejected = false
let duplicateSubmissionError = ''
try {
  await signed.submit()
} catch (error) {
  duplicateSubmissionError =
    error instanceof Error ? error.message : String(error)
  const providerErrorCode = (error as any)?.data?.code ?? (error as any)?.code
  const providerMessage = error instanceof Error ? error.message : String(error)
  const yaciSpentInputs = /All inputs are spent\. Transaction has probably already been included/i.test(providerMessage)
  if (providerErrorCode !== 'BadInputsUTxO' && !yaciSpentInputs) {
    throw new Error(
      'FundTreasury replay gate failed: a Cardano spent-input rejection was not demonstrated',
      { cause: error },
    )
  }
  duplicateSubmissionRejected = true
}

if (!duplicateSubmissionRejected) {
  throw new Error(
    'FundTreasury duplicate signed transaction was accepted; expected consumed-input rejection',
  )
}

const postPoolUtxos = await waitFor(
  () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
  (xs) => xs.some((u) => u.txHash === txHash && u.assets[poolUnit] === 1n),
  'FundTreasury continuing Pool UTxO',
)
const postPool = postPoolUtxos.find(
  (u) => u.txHash === txHash && u.assets[poolUnit] === 1n,
) as UTxO

if (postPool.assets.lovelace !== FUNDED_POOL_LOVELACE) {
  throw new Error('unexpected funded Pool lovelace')
}

const postPoolRef = ref(postPool)
const expectedPre = expectedAdaUsdmValue(INITIAL_POOL_LOVELACE)
const expectedPost = expectedAdaUsdmValue(FUNDED_POOL_LOVELACE)

if (expectedPre !== preLiquidity || expectedPost !== postLiquidity) {
  throw new Error('independent expected valuation mismatch')
}

const txResponse = await fetch(API + '/txs/' + txHash + '/utxos')
if (!txResponse.ok) {
  throw new Error('Yaci tx/utxos query failed: ' + txResponse.status)
}
const txUtxos = await txResponse.json()
const inputSeparation = assertYaciCollateralDisjointness(
  txUtxos,
  {
    spending: [poolRef],
    reference: [ref(oracleRef)],
  },
  'FundTreasury',
)

const evidence = {
  purpose: 'RT-1.5 real-local-cardano-fund-treasury-oracle-valuation',
  bootstrapHash,
  transactionRef: txHash,
  txCbor,
  evaluationEvidenceFile: 'fund-treasury-evaluation-attempts.json',
  submission: {
    submitted: true,
    confirmedByAwaitTx: true,
  },
  transactionUtxos: txUtxos,
  inputSeparation,
  collateralInputs: inputSeparation.collateralReferences,
  action: 'FundTreasury',
  preState: {
    poolRef,
    poolLovelace: INITIAL_POOL_LOVELACE.toString(),
    datumLiquidityUsdmSubunits: preLiquidity.toString(),
  },
  oracleReference: {
    ref: ref(oracleRef),
    stateUnit: oracleStateUnit,
    publisherPkh: keyHash,
    assetPolicy: 'ADA',
    assetNameHex: '',
    priceUsdmSubunitsPerLovelace: ADA_PRICE_USDM_SUBUNITS.toString(),
    timestamp: now.toString(),
  },
  postState: {
    poolRef: postPoolRef,
    poolLovelace: FUNDED_POOL_LOVELACE.toString(),
    datumLiquidityUsdmSubunits: postLiquidity.toString(),
  },
  canonicalValuation: {
    formulaSemantics: 'Economic.poolUsdmValue -> totalUsdmValue -> ADA amount excludes minUtxoLovelace -> ceilingDiv(price)',
    minUtxoLovelace: MIN_UTXO_LOVELACE.toString(),
    expectedPreUsdmSubunits: expectedPre.toString(),
    expectedPostUsdmSubunits: expectedPost.toString(),
    validatorAcceptedDatumEquality: true,
  },
  executableLiquidityCorrelation: {
    observationReference: executableLiquidityObservation.observationReference,
    sourceSetExact: true,
    poolInputReference: poolRef,
    observedPoolUsdmValue: preLiquidity.toString(),
    authenticatedPoolValueMatchesObservation: true,
  },
  duplicateSubmission: {
    attempted: true,
    rejected: duplicateSubmissionRejected,
    error: duplicateSubmissionError,
  },
  producedUtxos: [postPoolRef],
  yaciTransactionUtxos: txUtxos,
  evidenceFingerprint: hashJson({
    bootstrapHash,
    txHash,
    poolRef,
    oracleRef: ref(oracleRef),
    postPoolRef,
    preLiquidity,
    postLiquidity,
  }),
}

writeFileSync(
  'audit/yaci-evidence/fund-treasury-oracle-valuation.json',
  JSON.stringify(evidence, null, 2),
)

console.log(JSON.stringify({
  transactionRef: txHash,
  bootstrapHash,
  poolInput: poolRef,
  oracleReference: ref(oracleRef),
  postPool: postPoolRef,
  preLiquidity: preLiquidity.toString(),
  postLiquidity: postLiquidity.toString(),
}, null, 2))
