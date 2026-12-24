/**
 * Current lab trigger: real Reveal path is intentionally executed on every lab-relevant source change.
 * RF10/RF11 — real Yaci/Cardano Reveal realization trace.
 *
 * Evidence-backed fixture:
 *   Prize Pending/BeaconReady + B1PrizePool
 *       -> one atomic Reveal
 *       -> Revealed Prize + updated Pool
 *
 * The bootstrap creates only the minimum test state. It does not define
 * production token economics and does not replace the existing validators.
 */

import {
  Constr,
  Data,
  Lucid,
  Blockfrost,
  getAddressDetails,
  scriptFromNative,
  mintingPolicyToId,
  validatorToScriptHash,
  validatorToAddress,
  type Script,
  type UTxO,
} from '@lucid-evolution/lucid'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

import { assertYaciCollateralDisjointness } from './assert-yaci-collateral-disjointness'
import { selectYaciReferenceScriptUtxo } from './select-yaci-reference-script-utxo'
import { buildScriptsFromLucid } from '../../src/loadValidator'
import { createCardanoExecutionAdapter } from '../../Adapter/CARDANO/runtime/CardanoExecutionAdapter'
import {
  defaultPrizeTable,
  generateSymbols,
  classifyRowTier,
  rowPayoutTotal,
} from '../../src/gameRules'
import {
  deriveBeacon,
  deriveSymbolsSeed,
  deriveTicketSeed,
  encodeBeaconTarget,
  field,
  fromHex,
  playerCommitment,
  sha256,
  ticketCommitment,
  toHex,
} from '../../src/beacon'
import {
  assertCardanoObservedTransitionBinding,
  type CardanoObservedTransitionEvidence,
} from '../../Adapter/CARDANO/observation/CardanoObservedTransitionEvidence'
import {
  assertExecutableLiquidityMatchesAuthenticatedPool,
  type ExecutableLiquidityObservation,
} from '../../Adapter/CARDANO/observation/ExecutableLiquidityObservation'

const API = 'http://127.0.0.1:8080/api/v1'
const PRICE_USDM = 100n
const TOTAL_LIQUIDITY_USDM = 100_000n
const TICKET_NAME_HEX = '52462d5245414c2d52455645414c'
const ORACLE_STATE_POLICY_ID = '00'.repeat(28)
const ORACLE_STATE_TOKEN_NAME_HEX = '4f5241434c45' // ORACLE test identity; zero policy id remains fixture-only
const MAINCHAIN_REF = new Uint8Array(32)
const MATERIOS_CONTEXT = new Uint8Array(32)
const GAME_VERSION = new TextEncoder().encode('V1')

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

function hashJson(value: unknown): string {
  return createHash('sha256')
    .update(JSON.stringify(value, (_key, v) => typeof v === 'bigint' ? v.toString() : v))
    .digest('hex')
}

function ref(u: UTxO): string {
  return u.txHash + '#' + u.outputIndex
}

function c(index: number, fields: any[] = []): any {
  return new Constr(index, fields)
}

function prizeDatum(
  ticketPolicyId: string,
  prizePoolHash: string,
  playerCommitmentHex: string,
  commitmentHex: string,
  beaconValueHex: string,
  issuedAt: bigint,
  expiresAt: bigint,
): any {
  return c(0, [
    ticketPolicyId,
    TICKET_NAME_HEX,
    playerCommitmentHex,
    PRICE_USDM,
    commitmentHex,
    toHex(GAME_VERSION),
    1n,
    0n,
    '',
    '',
    c(0),
    '',
    0n,
    c(0, [0n, 0n, toHex(MAINCHAIN_REF), toHex(GAME_VERSION)]),
    c(1),
    beaconValueHex,
    '11'.repeat(32),
    toHex(MATERIOS_CONTEXT),
    prizePoolHash,
    issuedAt,
    expiresAt,
    0n,
    0n,
  ])
}

function poolDatum(prizeHash: string, liquidity: bigint, reserve: bigint, count: bigint, liabilities: bigint): any {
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

const wallet = JSON.parse(
  readFileSync('/tmp/immortal-yaci-test-wallet.json', 'utf8'),
)
const provider = new Blockfrost(API, '')

// Yaci is a private devnet, not Preprod. Use the actual Shelley genesis
// systemStart and the live cluster slot length so POSIX-millisecond validity
// bounds (validTo) map to slots on this ledger rather than Preprod's timeline.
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
console.log(JSON.stringify({
  slotConfig: {
    systemStart: shelleyGenesis.systemStart,
    zeroTime,
    zeroSlot: 0,
    slotLengthMs,
  },
}, null, 2))
const lucid = await Lucid(provider, 'Custom', { slotConfig })
const protocolParameters = await provider.getProtocolParameters()
const jsonReplacer = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? value.toString() : value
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
const keyHash = details.paymentCredential && details.paymentCredential.hash
if (!keyHash) throw new Error('test wallet has no payment key hash')

const testPolicy = nativePolicy(keyHash)
const testPolicyId = mintingPolicyToId(testPolicy)
const poolTokenNameHex = '504f4f4c'
const liquidityTokenNameHex = '5553444d'
const poolUnit = testPolicyId + poolTokenNameHex
const liquidityUnit = testPolicyId + liquidityTokenNameHex
const ticketUnit = testPolicyId + TICKET_NAME_HEX

const lucidCompat = {
  ...lucid,
  utils: {
    validatorToScriptHash,
    mintingPolicyToId,
    validatorToAddress: (script: Script) => validatorToAddress('Preprod', script),
  },
}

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

const issuedAt = BigInt(Date.now())

// Yaci's local era forecast is finite. Keep this audit fixture's validity
// upper bound inside the current epoch horizon instead of assuming a one-hour
// forecast that Ogmios cannot convert to a slot (PastHorizon).
const epochResponse = await fetch(API + '/epochs/latest')
if (!epochResponse.ok) {
  throw new Error('Yaci latest-epoch query failed: ' + epochResponse.status)
}
const latestEpoch = await epochResponse.json() as { epoch?: number; end_time?: number }
const epochEndSeconds = Number(latestEpoch.end_time)
if (!Number.isSafeInteger(epochEndSeconds) || epochEndSeconds <= 0) {
  throw new Error('Yaci latest epoch is missing a valid end_time')
}
const safetyMarginMs = 120_000n
const epochHorizonLimit = BigInt(epochEndSeconds) * 1000n - safetyMarginMs
const requestedExpiresAt = issuedAt + 3_600_000n
const expiresAt = requestedExpiresAt < epochHorizonLimit ? requestedExpiresAt : epochHorizonLimit
if (expiresAt - issuedAt < 120_000n) {
  throw new Error('Insufficient validity window before Yaci epoch horizon')
}
console.log(JSON.stringify({
  validityWindow: {
    epoch: latestEpoch.epoch ?? null,
    issuedAt: Number(issuedAt),
    requestedExpiresAt: Number(requestedExpiresAt),
    epochEndTime: epochEndSeconds * 1000,
    selectedExpiresAt: Number(expiresAt),
    safetyMarginMs: Number(epochHorizonLimit - expiresAt) + Number(safetyMarginMs),
  },
}, null, 2))
const playerSecret = fromHex('01'.repeat(32))

const beaconValue = await deriveBeacon(
  0,
  0,
  MAINCHAIN_REF,
  fromHex('11'.repeat(32)),
  MATERIOS_CONTEXT,
  GAME_VERSION,
)
const playerCommitmentHex = toHex(
  await playerCommitment(0, 1, playerSecret),
)
const commitmentHex = toHex(
  await ticketCommitment(
    new TextEncoder().encode('RF-REAL-REVEAL'),
    fromHex(playerCommitmentHex),
    GAME_VERSION,
    1,
    Number(PRICE_USDM),
    encodeBeaconTarget({
      networkId: 0,
      round: 0,
      mainchainRef: MAINCHAIN_REF,
      version: GAME_VERSION,
    }),
  ),
)

const ticketSeed = await deriveTicketSeed(
  0,
  1,
  playerSecret,
  beaconValue,
  GAME_VERSION,
)
const symbolsSeed = await deriveSymbolsSeed(ticketSeed)
const symbols = await generateSymbols(symbolsSeed)
const digest = await sha256(symbolsSeed)
const expectedResult = await sha256(
  new Uint8Array([...field(digest), ...field(symbols)]),
)
const row1Tier = classifyRowTier(symbols.slice(0, 3))
const row2Tier = classifyRowTier(symbols.slice(3, 6))
const payout = BigInt(
  rowPayoutTotal(defaultPrizeTable, row1Tier, row2Tier, Number(PRICE_USDM)),
)
const prizeTier = Math.max(row1Tier, row2Tier)

const prePrizeDatum = prizeDatum(
  testPolicyId,
  scripts.b1PrizePoolHash,
  playerCommitmentHex,
  commitmentHex,
  toHex(beaconValue),
  issuedAt,
  expiresAt,
)

const postPrizeDatum = c(0, [
  testPolicyId,
  TICKET_NAME_HEX,
  playerCommitmentHex,
  PRICE_USDM,
  commitmentHex,
  toHex(GAME_VERSION),
  1n,
  payout,
  '',
  '',
  c(1),
  toHex(expectedResult),
  BigInt(prizeTier),
  c(0, [0n, 0n, toHex(MAINCHAIN_REF), toHex(GAME_VERSION)]),
  c(1),
  toHex(beaconValue),
  '11'.repeat(32),
  toHex(MATERIOS_CONTEXT),
  scripts.b1PrizePoolHash,
  issuedAt,
  expiresAt,
  BigInt(row1Tier),
  BigInt(row2Tier),
])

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
  payout,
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
    {
      lovelace: 3_000_000n,
      [ticketUnit]: 1n,
    },
  )
  .addSigner(address)
  .complete()

const bootstrapSigned = await bootstrap.sign.withWallet().complete()
const bootstrapHash = await bootstrapSigned.submit()
await lucid.awaitTx(bootstrapHash)

const prizeUtxos = await waitFor(
  () => lucid.utxosAt(scripts.prizeAddress as string),
  (xs) => xs.some((u) => u.assets[ticketUnit] === 1n),
  'bootstrapped Prize UTxO',
)
const poolUtxos = await waitFor(
  () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
  (xs) => xs.some((u) => u.assets[poolUnit] === 1n),
  'bootstrapped B1PrizePool UTxO',
)
const prizeUtxo = prizeUtxos.find((u) => u.assets[ticketUnit] === 1n) as UTxO
const poolUtxo = poolUtxos.find((u) => u.assets[poolUnit] === 1n) as UTxO

// Real-ledger executable-liquidity correlation witness.
// This fixture's liquidity asset is deliberately a 1:1 USDM test asset, so
// the authenticated fixture valuation is the exact observed quantity.
// It is NOT a substitute for production Economic.poolUsdmValue oracle
// valuation; the latter remains an explicit conformance requirement.
const poolRef = ref(poolUtxo)
const fixturePoolUsdmValue = poolUtxo.assets[liquidityUnit] ?? 0n
const executableLiquidityObservation: ExecutableLiquidityObservation = {
  observationReference: 'RF10-RF11-YACI-POOL-LIQUIDITY-' + poolRef,
  observedAt: BigInt(Date.now()),
  sourceInputReferences: [poolRef],
  utxos: [{
    txHash: poolUtxo.txHash,
    index: poolUtxo.outputIndex,
    usdmValue: fixturePoolUsdmValue,
    spendable: true,
    ringFenced: false,
  }],
  declaredUsdmLiquidity: fixturePoolUsdmValue,
}
assertExecutableLiquidityMatchesAuthenticatedPool(
  executableLiquidityObservation,
  poolRef,
  fixturePoolUsdmValue,
)

const preStateFingerprint = hashJson({
  prizeRef: ref(prizeUtxo),
  prizeDatum: prizeUtxo.datum,
  poolRef: ref(poolUtxo),
  poolDatum: poolUtxo.datum,
})

// Publish the two validator scripts as reference-script UTxOs before building Reveal.
const prizeReferenceTx = await lucid
  .newTx()
  .pay.ToAddressWithData(
    address,
    undefined,
    { lovelace: 2_000_000n },
    scripts.prizeValidator as Script,
  )
  .complete()
const prizeReferenceSigned = await prizeReferenceTx.sign.withWallet().complete()
const prizeReferenceHash = await prizeReferenceSigned.submit()
await lucid.awaitTx(prizeReferenceHash)

const poolReferenceTx = await lucid
  .newTx()
  .pay.ToAddressWithData(
    address,
    undefined,
    { lovelace: 2_000_000n },
    scripts.b1PrizePool as Script,
  )
  .complete()
const poolReferenceSigned = await poolReferenceTx.sign.withWallet().complete()
const poolReferenceHash = await poolReferenceSigned.submit()
await lucid.awaitTx(poolReferenceHash)

const expectedPrizeHash = validatorToScriptHash(scripts.prizeValidator as Script)
const expectedPoolHash = validatorToScriptHash(scripts.b1PrizePool as Script)

// Resolve each exact script-bearing output from Yaci transaction details.
// Do not select by txHash alone: the transaction also creates a change output,
// which may be returned first by utxosAt(address) and is not the reference script.
async function referenceTransactionOutputs(txHash: string, label: string): Promise<unknown[]> {
  const response = await fetch(API + '/txs/' + txHash)
  if (!response.ok) {
    throw new Error(label + ': Yaci transaction-details query failed: HTTP ' + response.status)
  }
  const details = await response.json() as { outputs?: unknown }
  if (!Array.isArray(details.outputs)) {
    throw new Error(label + ': Yaci transaction details contain no outputs array')
  }
  return details.outputs
}

const [referenceUtxos, prizeReferenceOutputs, poolReferenceOutputs] = await Promise.all([
  lucid.utxosAt(address),
  referenceTransactionOutputs(prizeReferenceHash, 'PrizeValidator reference transaction'),
  referenceTransactionOutputs(poolReferenceHash, 'B1PrizePool reference transaction'),
])

const prizeReferenceUtxo = selectYaciReferenceScriptUtxo(
  prizeReferenceHash,
  prizeReferenceOutputs,
  referenceUtxos,
  expectedPrizeHash,
  'PrizeValidator',
)
const poolReferenceUtxo = selectYaciReferenceScriptUtxo(
  poolReferenceHash,
  poolReferenceOutputs,
  referenceUtxos,
  expectedPoolHash,
  'B1PrizePool',
)

// Some provider versions rehydrate a valid reference-script output without
// decoding scriptRef. Restore only the already-known script bytes after the
// exact output index and on-ledger reference_script_hash have been verified.
const prizeReferenceInput = {
  ...prizeReferenceUtxo,
  scriptRef: (prizeReferenceUtxo as any).scriptRef ?? scripts.prizeValidator,
}
const poolReferenceInput = {
  ...poolReferenceUtxo,
  scriptRef: (poolReferenceUtxo as any).scriptRef ?? scripts.b1PrizePool,
}
if (validatorToScriptHash((prizeReferenceInput as any).scriptRef) !== expectedPrizeHash) {
  throw new Error('PrizeValidator reference script hash mismatch')
}
if (validatorToScriptHash((poolReferenceInput as any).scriptRef) !== expectedPoolHash) {
  throw new Error('B1PrizePool reference script hash mismatch')
}

// Lucid Evolution 0.6.5 chooses collateral from the full walletInputs
// array after coin selection, without excluding inputs it has just selected
// for spending. Keep the two roles disjoint by preparing two dedicated ADA
// UTxOs: the fee input is explicitly collected, while presetWalletInputs
// contains only the unspent collateral candidate and coin selection is off.
const referenceScriptRefs = new Set([
  ref(prizeReferenceUtxo),
  ref(poolReferenceUtxo),
])
const fundingCandidates = (await lucid.utxosAt(address))
  .filter((utxo) =>
    !referenceScriptRefs.has(ref(utxo)) &&
    !(utxo as any).scriptRef &&
    Object.keys(utxo.assets).length === 1 &&
    typeof utxo.assets.lovelace === 'bigint' &&
    utxo.assets.lovelace >= 30_000_000n,
  )
  .sort((a, b) =>
    a.assets.lovelace > b.assets.lovelace ? -1 :
    a.assets.lovelace < b.assets.lovelace ? 1 : 0,
  )
const fundingSource = fundingCandidates[0]
if (!fundingSource) {
  throw new Error('REVEAL: no ADA-only wallet UTxO can fund isolated fee and collateral outputs')
}

const feeCollateralFundingTx = await lucid
  .newTx()
  .pay.ToAddress(address, { lovelace: 10_000_000n })
  .pay.ToAddress(address, { lovelace: 7_000_000n })
  .addSigner(address)
  .complete({ presetWalletInputs: [fundingSource] })
const feeCollateralFundingSigned = await feeCollateralFundingTx.sign.withWallet().complete()
const feeCollateralFundingHash = await feeCollateralFundingSigned.submit()
await lucid.awaitTx(feeCollateralFundingHash)

const feeCollateralFundingUtxos = await waitFor(
  () => lucid.utxosAt(address),
  (utxos) =>
    utxos.some((utxo) =>
      utxo.txHash === feeCollateralFundingHash &&
      utxo.assets.lovelace === 10_000_000n &&
      Object.keys(utxo.assets).length === 1,
    ) &&
    utxos.some((utxo) =>
      utxo.txHash === feeCollateralFundingHash &&
      utxo.assets.lovelace === 7_000_000n &&
      Object.keys(utxo.assets).length === 1,
    ),
  'isolated Reveal fee and collateral UTxOs',
)
const feeUtxo = feeCollateralFundingUtxos.find((utxo) =>
  utxo.txHash === feeCollateralFundingHash &&
  utxo.assets.lovelace === 10_000_000n &&
  Object.keys(utxo.assets).length === 1,
)
const collateralUtxo = feeCollateralFundingUtxos.find((utxo) =>
  utxo.txHash === feeCollateralFundingHash &&
  utxo.assets.lovelace === 7_000_000n &&
  Object.keys(utxo.assets).length === 1,
)
if (!feeUtxo || !collateralUtxo) {
  throw new Error('REVEAL: isolated fee/collateral outputs were not materialized')
}
if (
  ref(feeUtxo) === ref(collateralUtxo) ||
  ref(feeUtxo) === ref(fundingSource) ||
  ref(collateralUtxo) === ref(fundingSource) ||
  referenceScriptRefs.has(ref(feeUtxo)) ||
  referenceScriptRefs.has(ref(collateralUtxo))
) {
  throw new Error('REVEAL: isolated fee/collateral UTxO references are not disjoint')
}

const revealInputRoleReferences = [
  ref(prizeUtxo),
  ref(poolUtxo),
  ref(feeUtxo),
  ref(collateralUtxo),
  ref(prizeReferenceUtxo),
  ref(poolReferenceUtxo),
]
if (new Set(revealInputRoleReferences).size !== revealInputRoleReferences.length) {
  throw new Error('REVEAL: one UTxO is assigned to multiple spending/reference/collateral roles')
}
console.log(JSON.stringify({
  result: 'REVEAL_ALL_INPUT_ROLES_DISJOINT',
  inputRoleReferences: revealInputRoleReferences,
}, null, 2))
console.log(JSON.stringify({
  result: 'REVEAL_FEE_COLLATERAL_INPUTS_ISOLATED',
  fundingSource: ref(fundingSource),
  fundingTransaction: feeCollateralFundingHash,
  feeInput: ref(feeUtxo),
  feeInputLovelace: feeUtxo.assets.lovelace.toString(),
  collateralInput: ref(collateralUtxo),
  collateralInputLovelace: collateralUtxo.assets.lovelace.toString(),
}, null, 2))

const revealBuilder = await lucid
  .newTx()
  .readFrom([prizeReferenceInput, poolReferenceInput])
  .collectFrom([feeUtxo])
  .collectFrom([prizeUtxo], Data.to(c(1, [toHex(playerSecret)])))
  .attach.SpendingValidator(scripts.prizeValidator as Script)
  .collectFrom([poolUtxo], Data.to(c(2, [PRICE_USDM])))
  .attach.SpendingValidator(scripts.b1PrizePool as Script)
  .pay.ToContract(
    scripts.prizeAddress as string,
    { kind: 'inline', value: Data.to(postPrizeDatum) },
    prizeUtxo.assets,
  )
  .pay.ToContract(
    scripts.b1PrizePoolAddress as string,
    { kind: 'inline', value: Data.to(postPoolDatum) },
    poolUtxo.assets,
  )
  .addSigner(address)
  .validTo(Number(expiresAt))

// Capture the exact Yaci evaluation response. Lucid Evolution 0.6.5 expects
// Blockfrost's { result: { EvaluationResult: ... } } envelope; do not fabricate
// execution units when the local provider returns another shape.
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
      purpose: 'Reveal',
      requestUrl: new URL(requestUrl).pathname,
      status: response.status,
      contentType: response.headers.get('content-type'),
      requestBody,
      responseBody,
    }
    evaluationAttempts.push(captured)
    writeFileSync(
      'audit/yaci-evidence/reveal-evaluation-attempts.json',
      JSON.stringify(evaluationAttempts, null, 2),
    )
    console.log(JSON.stringify(captured))
  }
  return response
}
let reveal: any
try {
  reveal = await revealBuilder.complete({
    localUPLCEval: false,
    coinSelection: false,
    presetWalletInputs: [collateralUtxo],
  })
} finally {
  globalThis.fetch = originalFetch
  if (evaluationAttempts.length > 0) {
    writeFileSync(
      'audit/yaci-evidence/reveal-evaluation-attempts.json',
      JSON.stringify(evaluationAttempts, null, 2),
    )
  }
}

let signedReveal: any = null
/*
 * Audit harness only: this trace measures a real Yaci ledger realization.
 * It is not the production economic-admission path. Production economic
 * orchestrators must use submitEconomic() with an authoritative witness.
 */
const executionAdapter = createCardanoExecutionAdapter({
  signTx: async (tx: unknown) => {
    signedReveal = await (tx as any).sign.withWallet().complete()
    return signedReveal
  },
  submitTx: async (signedTx: unknown) => (signedTx as any).submit(),
})
const submission = await executionAdapter.submitInfrastructure(reveal)
const txHash = submission.transactionRef
if (!signedReveal) throw new Error('Adapter did not retain the signed Reveal for replay evidence')
const txCbor = signedReveal.toCBOR()
const txBytes = Buffer.from(txCbor, 'hex').length
console.log(JSON.stringify({
  revealSerializedBytes: txBytes,
  maxTxSize: protocolParameters.maxTxSize ?? null,
  belowMaxTxSize: typeof protocolParameters.maxTxSize === 'number'
    ? txBytes <= protocolParameters.maxTxSize
    : null,
  prizeReference: ref(prizeReferenceUtxo),
  poolReference: ref(poolReferenceUtxo),
  feeInput: ref(feeUtxo),
  collateralInput: ref(collateralUtxo),
}, null, 2))
if (typeof protocolParameters.maxTxSize === 'number' && txBytes > protocolParameters.maxTxSize) {
  throw new Error(`Reveal transaction remains over maxTxSize: ${txBytes} > ${protocolParameters.maxTxSize}`)
}
writeFileSync(
  'audit/yaci-evidence/reveal-tx.cbor',
  Buffer.from(txCbor, 'hex'),
)
writeFileSync(
  'audit/yaci-evidence/reveal-protocol-parameters.json',
  JSON.stringify(protocolParameters, jsonReplacer, 2),
)
await lucid.awaitTx(txHash)

const postPrizeUtxos = await waitFor(
  () => lucid.utxosAt(scripts.prizeAddress as string),
  (xs) => xs.some((u) => u.txHash === txHash && u.assets[ticketUnit] === 1n),
  'revealed Prize UTxO',
)
const postPoolUtxos = await waitFor(
  () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
  (xs) => xs.some((u) => u.txHash === txHash && u.assets[poolUnit] === 1n),
  'revealed B1PrizePool UTxO',
)
const postPrize = postPrizeUtxos.find((u) => u.txHash === txHash && u.assets[ticketUnit] === 1n) as UTxO
const postPool = postPoolUtxos.find((u) => u.txHash === txHash && u.assets[poolUnit] === 1n) as UTxO

const postStateFingerprint = hashJson({
  prizeRef: ref(postPrize),
  prizeDatum: postPrize.datum,
  poolRef: ref(postPool),
  poolDatum: postPool.datum,
})

const actionFingerprint = hashJson({
  actionClass: 'REVEAL',
  ticketInput: ref(prizeUtxo),
  poolInput: ref(poolUtxo),
  ticketPolicyId: testPolicyId,
  ticketNameHex: TICKET_NAME_HEX,
  priceUsdm: PRICE_USDM,
  payout,
  row1Tier,
  row2Tier,
  prizeTier,
  resultHex: toHex(expectedResult),
  feeInputReference: ref(feeUtxo),
  collateralInputReference: ref(collateralUtxo),
  referenceInputReferences: [ref(prizeReferenceUtxo), ref(poolReferenceUtxo)],
})

const evidence: CardanoObservedTransitionEvidence = {
  evidenceId: hashJson({
    fixtureId: 'RF10-RF11-YACI-REVEAL-001',
    actionFingerprint,
    preStateFingerprint,
    postStateFingerprint,
    transactionRef: txHash,
  }),
  fixtureId: 'RF10-RF11-YACI-REVEAL-001',
  actionClass: 'REVEAL',
  environment: 'local-yaci-devnet',
  preStateObservationFingerprint: preStateFingerprint,
  postStateObservationFingerprint: postStateFingerprint,
  actionObservationFingerprint: actionFingerprint,
  transactionRef: txHash,
}

assertCardanoObservedTransitionBinding(evidence, {
  actionClass: 'REVEAL',
  environment: 'local-yaci-devnet',
  preStateObservationFingerprint: preStateFingerprint,
  postStateObservationFingerprint: postStateFingerprint,
  actionObservationFingerprint: actionFingerprint,
  transactionRef: txHash,
})

let replayRejected = false
let replayError = ''
try {
  await signedReveal.submit()
} catch (error) {
  replayError = error instanceof Error ? error.message : String(error)
  const providerErrorCode = (error as any)?.data?.code ?? (error as any)?.code
  const providerMessage = error instanceof Error ? error.message : String(error)
  const yaciSpentInputs = /All inputs are spent\. Transaction has probably already been included/i.test(providerMessage)
  if (providerErrorCode !== 'BadInputsUTxO' && !yaciSpentInputs) {
    throw new Error('Reveal replay gate failed: a Cardano spent-input rejection was not demonstrated', { cause: error })
  }
  replayRejected = true
}
if (!replayRejected) {
  throw new Error('stale/duplicate Reveal submission was unexpectedly accepted')
}

const txResponse = await fetch(API + '/txs/' + txHash)
if (!txResponse.ok) {
  throw new Error('Yaci transaction-details query failed: ' + txResponse.status)
}
const txUtxos = await txResponse.json()
const inputSeparation = assertYaciCollateralDisjointness(
  txUtxos,
  {
    spending: [ref(prizeUtxo), ref(poolUtxo), ref(feeUtxo)],
    reference: [ref(prizeReferenceUtxo), ref(poolReferenceUtxo)],
  },
  'REVEAL',
)

writeFileSync(
  'audit/yaci-evidence/reveal-transition.json',
  JSON.stringify({
    purpose: 'real-local-cardano-economic-reveal',
    bootstrapHash,
    transactionRef: txHash,
    txCbor,
    action: {
      actionClass: 'REVEAL',
      priceUsdm: PRICE_USDM.toString(),
      payout: payout.toString(),
      row1Tier,
      row2Tier,
      prizeTier,
      resultHex: toHex(expectedResult),
    },
    preState: {
      prizeRef: ref(prizeUtxo),
      poolRef: ref(poolUtxo),
      fingerprint: preStateFingerprint,
    },
    postState: {
      prizeRef: ref(postPrize),
      poolRef: ref(postPool),
      fingerprint: postStateFingerprint,
    },
    // All ordinary spending inputs, including the dedicated fee input.
    // The collateral and reference inputs are recorded separately below.
    consumedUtxos: [ref(prizeUtxo), ref(poolUtxo), ref(feeUtxo)],
    economicStateInputs: [ref(prizeUtxo), ref(poolUtxo)],
    auxiliaryFeeInput: ref(feeUtxo),
    collateralInput: ref(collateralUtxo),
    referenceInputs: [ref(prizeReferenceUtxo), ref(poolReferenceUtxo)],
    producedUtxos: [ref(postPrize), ref(postPool)],
    executableLiquidityCorrelation: {
      observationReference: executableLiquidityObservation.observationReference,
      poolInputReference: poolRef,
      observedPoolUsdmValue: fixturePoolUsdmValue.toString(),
      sourceSetExact: true,
      valuationMode: 'fixture-1-to-1-test-asset',
      canonicalEconomicPoolUsdmValueEvaluated: false,
    },
    observedCardanoTransitionEvidence: evidence,
    replay: {
      rejected: replayRejected,
      error: replayError,
    },
    yaciTransactionUtxos: txUtxos,
    inputSeparation,
    collateralInputs: inputSeparation.collateralReferences,
  }, null, 2),
)

console.log(JSON.stringify({
  transactionRef: txHash,
  bootstrapHash,
  consumedUtxos: [ref(prizeUtxo), ref(poolUtxo), ref(feeUtxo)],
  economicStateInputs: [ref(prizeUtxo), ref(poolUtxo)],
  feeInput: ref(feeUtxo),
  collateralInput: ref(collateralUtxo),
  referenceInputs: [ref(prizeReferenceUtxo), ref(poolReferenceUtxo)],
  producedUtxos: [ref(postPrize), ref(postPool)],
  payout: payout.toString(),
  replayRejected,
}, null, 2))
