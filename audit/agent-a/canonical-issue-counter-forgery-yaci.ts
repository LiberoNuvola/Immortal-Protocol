/**
 * Agent A — canonical Issue with a counterfeit parallel Counter.
 *
 * LOCAL YACI ONLY. This is an adversarial characterization of the CURRENT
 * unmarked Counter/MintPolicy topology, not a production implementation.
 *
 * Sequence:
 *  1. Execute one full canonical Issue through the real Plutus MintPolicy,
 *     CounterValidator and B1PrizePool validator.
 *  2. Leave its real Counter continuation (n+1) unspent.
 *  3. Create a second public-address Counter UTxO with stale datum n.
 *  4. Attempt a second otherwise-canonical Issue using only that counterfeit
 *     Counter input. The expected security finding is duplicate serial mint:
 *     the same ticket asset unit is minted again while the real Counter stays.
 *
 * Important: the current MintPolicy encodes serial n as a one-byte token name.
 * This probe does NOT claim to exercise the proposed U53BE7-V1 candidate.
 */
import {
  CML,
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

import {
  Lucid as LegacyLucid,
  Blockfrost as LegacyBlockfrost,
} from 'lucid-cardano'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

import {
  buildScriptsFromLucid,
  counterValidator as rawCounterValidator,
} from '../../src/loadValidator'
import { defaultPrizeTable } from '../../src/gameRules'
import { encodeBeaconTarget, ticketCommitment, toHex } from '../../src/beacon'

const API = 'http://127.0.0.1:8080/api/v1'
const OUT = 'audit/yaci-evidence'
const SEED =
  'test test test test test test test test test test test test test test test test test test test test test test test sauce'

const SERIAL = 7n
const NEXT_SERIAL = SERIAL + 1n
// Current Plutus MintPolicy.tokenNameFromInteger uses consByteString n emptyByteString.
const TICKET_NAME_HEX = Buffer.from([Number(SERIAL)]).toString('hex')
const PRICE_USDM = 100n
const LIQUIDITY_USDM = 400_000n

const COUNTER_ADA = 10_000_000n
const POOL_ADA = 30_000_000n
const ORACLE_ADA = 5_000_000n
const REGISTRY_ADA = 5_000_000n
const PRIZE_ADA = 3_000_000n
const TREASURY_ADA = 2_000_000n
const REFERENCE_SCRIPT_ADA = 5_000_000n

const POOL_TOKEN_NAME_HEX = '504f4f4c' // POOL
const LIQUIDITY_TOKEN_NAME_HEX = '5553444d' // USDM fixture asset
const ORACLE_TOKEN_NAME_HEX = '4f5241434c45' // ORACLE
const ADA_ORACLE_PRICE = 250n
const ZERO32_HEX = '00'.repeat(32)
const GAME_VERSION = new TextEncoder().encode('V1')
const GAME_VERSION_HEX = toHex(GAME_VERSION)

type EvaluationRedeemer = {
  redeemer_tag: string
  redeemer_index: number
  ex_units: { mem: number; steps: number }
}
type EvaluationResponse = {
  fault?: unknown
  result?: { EvaluationResult?: Record<string, { memory: number; steps: number }> }
  message?: string
}

const c = (index: number, fields: any[] = []) => new Constr(index, fields)
const ref = (u: UTxO) => u.txHash + '#' + u.outputIndex
const sortedAssets = (assets: Record<string, bigint>) => Object.fromEntries(
  Object.entries(assets)
    .map(([unit, quantity]) => [unit, quantity.toString()] as const)
    .sort(([a], [b]) => a.localeCompare(b)),
)
const sameAssets = (a: Record<string, bigint>, b: Record<string, bigint>) =>
  JSON.stringify(sortedAssets(a)) === JSON.stringify(sortedAssets(b))
const hashJson = (value: unknown) => createHash('sha256')
  .update(JSON.stringify(value, (_key, item) =>
    typeof item === 'bigint' ? item.toString() : item))
  .digest('hex')

function nativePolicy(keyHash: string): Script {
  return scriptFromNative({
    type: 'all',
    scripts: [{ type: 'sig', keyHash }],
  } as any)
}

async function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitFor<T>(
  fn: () => Promise<T>,
  predicate: (value: T) => boolean,
  label: string,
): Promise<T> {
  for (let attempt = 0; attempt < 45; attempt += 1) {
    const value = await fn()
    if (predicate(value)) return value
    await wait(1000)
  }
  throw new Error('Timed out waiting for ' + label)
}

async function readAssetSupply(unit: string): Promise<{
  quantity: bigint
  status: number
  raw: unknown
}> {
  const response = await fetch(API + '/assets/' + encodeURIComponent(unit))
  const rawText = await response.text()
  if (!response.ok) {
    throw new Error('Yaci asset-supply query failed HTTP ' + response.status + ': ' + rawText.slice(0, 2000))
  }
  let raw: unknown
  try {
    raw = JSON.parse(rawText)
  } catch {
    throw new Error('Yaci asset-supply query returned non-JSON: ' + rawText.slice(0, 2000))
  }
  if (!raw || typeof raw !== 'object') {
    throw new Error('Yaci asset-supply response is not an object')
  }
  const record = raw as Record<string, unknown>
  const declaredUnit = record.unit ?? record.asset
  if (typeof declaredUnit === 'string' && declaredUnit !== unit) {
    throw new Error('Yaci asset-supply response unit mismatch: ' + declaredUnit + ' != ' + unit)
  }
  const quantityValue = record.quantity ?? record.total_supply ?? record.totalSupply
  if (typeof quantityValue !== 'string' && typeof quantityValue !== 'number') {
    throw new Error('Yaci asset-supply response has no integer quantity: ' + rawText.slice(0, 2000))
  }
  const quantityText = String(quantityValue)
  if (!/^(0|[1-9][0-9]*)$/.test(quantityText)) {
    throw new Error('Yaci asset-supply quantity is not a non-negative integer: ' + quantityText)
  }
  return { quantity: BigInt(quantityText), status: response.status, raw }
}

async function captureYaciProtocolParameters(): Promise<Record<string, unknown>> {
  const endpoints = [
    API + '/epochs/latest/parameters',
    API + '/epochs/parameters',
  ]
  const attempts: Array<Record<string, unknown>> = []

  for (const path of endpoints) {
    try {
      const response = await fetch(path)
      const rawText = await response.text()
      let parsed: unknown = null
      try {
        parsed = JSON.parse(rawText)
      } catch {
        // Preserve the text below; parsing failures are evidence, not a harness crash.
      }

      const record = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : {}
      const costModels = record.cost_models ?? record.costModels
      const modelCounts: Record<string, number | null> = {}
      if (costModels && typeof costModels === 'object' && !Array.isArray(costModels)) {
        for (const [name, model] of Object.entries(costModels as Record<string, unknown>)) {
          modelCounts[name] = Array.isArray(model)
            ? model.length
            : model && typeof model === 'object'
              ? Object.keys(model).length
              : null
        }
      }

      attempts.push({
        path,
        status: response.status,
        ok: response.ok,
        protocolMajorVersion: record.protocol_major_ver ?? record.protocolMajorVer ?? record.protocol_version ?? null,
        costModelKeys: Object.keys(modelCounts),
        costModelParameterCounts: modelCounts,
        responseBody: parsed ?? rawText.slice(0, 4000),
      })
    } catch (error) {
      attempts.push({
        path,
        error: serializeError(error),
      })
    }
  }

  const observation = {
    capturedAt: new Date().toISOString(),
    baseApi: API,
    endpoints: attempts,
  }
  writeFileSync(
    OUT + '/yaci-protocol-parameters-preflight.json',
    JSON.stringify(observation, null, 2),
  )
  console.log(JSON.stringify({
    event: 'YACI_PROTOCOL_PARAMETERS_PREFLIGHT',
    endpoints: attempts.map((attempt) => ({
      path: attempt.path,
      status: attempt.status ?? null,
      ok: attempt.ok ?? false,
      protocolMajorVersion: attempt.protocolMajorVersion ?? null,
      costModelKeys: attempt.costModelKeys ?? [],
      costModelParameterCounts: attempt.costModelParameterCounts ?? {},
      error: attempt.error ?? null,
    })),
  }))
  return observation
}

async function readYaciTip(): Promise<Record<string, unknown>> {
  const response = await fetch(API + '/blocks/latest')
  const body = await response.text()
  if (!response.ok) {
    throw new Error('Yaci tip query failed HTTP ' + response.status + ': ' + body.slice(0, 2000))
  }
  const parsed = JSON.parse(body) as Record<string, unknown>
  return parsed
}

function describeUtxos(utxos: UTxO[]) {
  return utxos
    .map((u) => ({
      ref: ref(u),
      txHash: u.txHash,
      outputIndex: u.outputIndex,
      address: u.address,
      datum: u.datum ?? null,
      datumHash: u.datumHash ?? null,
      assets: sortedAssets(u.assets),
    }))
    .sort((a, b) => a.ref.localeCompare(b.ref))
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    const value = error as Error & {
      status?: unknown
      statusCode?: unknown
      code?: unknown
      response?: unknown
      data?: unknown
      cause?: unknown
    }
    return {
      name: value.name,
      message: value.message,
      stack: value.stack ?? null,
      status: value.status ?? null,
      statusCode: value.statusCode ?? null,
      code: value.code ?? null,
      response: typeof value.response === 'string' ? value.response : null,
      data: typeof value.data === 'string' ? value.data : null,
      cause: value.cause instanceof Error ? value.cause.message : value.cause == null ? null : String(value.cause),
    }
  }
  return { value: String(error) }
}

function exUnitsWithMargin(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Yaci returned invalid execution units: ' + String(value))
  }
  return Number((BigInt(value) * 10_100n + 9_999n) / 10_000n)
}

function assertIssueRedeemerShape(budgets: EvaluationRedeemer[]): void {
  const spending = budgets.filter((x) => x.redeemer_tag === 'spend')
  const minting = budgets.filter((x) => x.redeemer_tag === 'mint')
  if (spending.length !== 2 || minting.length !== 1 || budgets.length !== 3) {
    throw new Error(
      'Canonical Issue must evaluate two spending and one minting redeemer; got ' +
      JSON.stringify(budgets),
    )
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })

  const wallet = JSON.parse(
    readFileSync('/tmp/immortal-yaci-test-wallet.json', 'utf8'),
  ) as { purpose?: string; address?: string; seed?: string }
  if (
    wallet.purpose !== 'ephemeral-local-devnet-only' ||
    wallet.seed !== SEED ||
    !wallet.address?.startsWith('addr_test1')
  ) {
    throw new Error('Missing or unexpected ephemeral local-Yaci wallet manifest')
  }

  const provider = new Blockfrost(API, '') as Blockfrost & {
    evaluateTx: (tx: string, additionalUTxOs?: any[]) => Promise<EvaluationRedeemer[]>
  }
  const tip = await (await fetch(API + '/blocks/latest')).json() as {
    slot: number
    time: number
  }
  if (
    !Number.isSafeInteger(tip.slot) ||
    tip.slot < 0 ||
    !Number.isSafeInteger(tip.time) ||
    tip.time <= 0
  ) {
    throw new Error('Yaci /blocks/latest lacks a valid slot/time: ' + JSON.stringify(tip))
  }
  const nowMs = BigInt(tip.time < 100_000_000_000 ? tip.time * 1000 : tip.time)
  const slotConfig = {
    zeroTime: Number(nowMs),
    zeroSlot: tip.slot,
    slotLength: 1000,
  }

  let evaluationPhase: 'bootstrap' | 'canonical-issue' | 'counterfeit-issue' = 'bootstrap'
  let counterfeitEvaluationError: string | null = null
  let counterfeitStage = 'not-started'
  let counterfeitSubmitError: string | null = null
  let counterfeitSubmitErrorEvidence: Record<string, unknown> | null = null
  let counterfeitSubmitAttempted = false
  let counterfeitExpectedTxHash: string | null = null
  const evaluationEvidence: Array<{ phase: string; budgets: EvaluationRedeemer[] }> = []

  async function evaluateYaci(tx: string): Promise<EvaluationRedeemer[]> {
    const cbor = tx.replace(/^0x/i, '')
    if (!/^[0-9a-fA-F]+$/.test(cbor) || cbor.length % 2 !== 0) {
      throw new Error('Invalid transaction CBOR passed to Yaci evaluator')
    }
    const response = await fetch(API + '/utils/txs/evaluate/utxos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cbor }),
    })
    const raw = await response.text()
    let parsed: EvaluationResponse
    try {
      parsed = JSON.parse(raw) as EvaluationResponse
    } catch {
      parsed = { message: raw }
    }
    if (!response.ok || parsed.fault || !parsed.result?.EvaluationResult) {
      throw new Error(
        'Yaci evaluation failed HTTP ' + response.status + ': ' + raw.slice(0, 3000),
      )
    }
    return Object.entries(parsed.result.EvaluationResult).map(([pointer, result]) => {
      const [redeemer_tag, index] = pointer.split(':')
      return {
        redeemer_tag,
        redeemer_index: Number(index),
        ex_units: {
          mem: exUnitsWithMargin(Number(result.memory)),
          steps: exUnitsWithMargin(Number(result.steps)),
        },
      }
    })
  }

  provider.evaluateTx = async (tx: string) => {
    let budgets: EvaluationRedeemer[]
    try {
      budgets = await evaluateYaci(tx)
    } catch (error) {
      if (evaluationPhase === 'counterfeit-issue') {
        counterfeitEvaluationError = error instanceof Error ? error.message : String(error)
      }
      throw error
    }
    if (budgets.length === 0) return []
    assertIssueRedeemerShape(budgets)
    evaluationEvidence.push({
      phase: evaluationPhase,
      budgets: budgets.map((x) => ({
        ...x,
        ex_units: { ...x.ex_units },
      })),
    })
    return budgets
  }

  const lucid = await Lucid(provider, 'Preprod', { slotConfig })
  lucid.selectWallet.fromSeed(wallet.seed)
  const address = await lucid.wallet().address()
  if (address !== wallet.address) {
    throw new Error('Derived wallet differs from ephemeral Yaci wallet manifest')
  }
  const keyHash = getAddressDetails(address).paymentCredential?.hash
  if (!keyHash) throw new Error('Test wallet has no payment key hash')

  const referenceWalletLucid = await Lucid(provider, 'Preprod', { slotConfig })
  referenceWalletLucid.selectWallet.fromSeed(wallet.seed, { accountIndex: 1 })
  const referenceAddress = await referenceWalletLucid.wallet().address()
  if (referenceAddress === address) {
    throw new Error('Reference-script receiver must be separate from the spending wallet')
  }

  const fixturePolicy = nativePolicy(keyHash)
  const fixturePolicyId = mintingPolicyToId(fixturePolicy)
  const poolUnit = fixturePolicyId + POOL_TOKEN_NAME_HEX
  const liquidityUnit = fixturePolicyId + LIQUIDITY_TOKEN_NAME_HEX
  const oracleUnit = fixturePolicyId + ORACLE_TOKEN_NAME_HEX

  // src/loadValidator.ts and ScriptSerialization.ts use lucid-cardano.
  // Build the parameterized topology with that same library rather than
  // passing a lucid-evolution facade across the package boundary.
  const protocolParameterPreflight = await captureYaciProtocolParameters()
  console.log(JSON.stringify({ event: 'BEFORE_LEGACY_LUCID_INIT' }))
  const legacyProvider = new LegacyBlockfrost(API, '')
  const legacyLucid = await LegacyLucid.new(legacyProvider, 'Preprod').catch((error: unknown) => {
    const details = serializeError(error)
    writeFileSync(
      OUT + '/legacy-lucid-initialization-error.json',
      JSON.stringify({
        stage: 'LegacyLucid.new',
        protocolParameterPreflight,
        error: details,
      }, null, 2),
    )
    console.error(JSON.stringify({
      event: 'LEGACY_LUCID_INITIALIZATION_FAILED',
      error: details,
    }))
    throw error
  })
  console.log(JSON.stringify({ event: 'LEGACY_LUCID_INITIALIZED' }))
  console.log(JSON.stringify({ event: 'BEFORE_BUILD_PARAMETERIZED_SCRIPTS' }))
  const scripts = buildScriptsFromLucid(
    legacyLucid,
    defaultPrizeTable,
    keyHash,
    fixturePolicyId,
    ORACLE_TOKEN_NAME_HEX,
    fixturePolicyId,
    POOL_TOKEN_NAME_HEX,
  )
  console.log(JSON.stringify({ event: 'PARAMETERIZED_SCRIPTS_BUILT' }))

  const legacyPoolHash = legacyLucid.utils.validatorToScriptHash(scripts.b1PrizePool as any)
  const evolutionPoolHash = validatorToScriptHash(scripts.b1PrizePool as Script)
  const legacyCounterHash = legacyLucid.utils.validatorToScriptHash(rawCounterValidator as any)
  const evolutionCounterHash = validatorToScriptHash(rawCounterValidator as Script)
  if (
    scripts.b1PrizePoolHash.toLowerCase() !== legacyPoolHash.toLowerCase() ||
    scripts.b1PrizePoolHash.toLowerCase() !== evolutionPoolHash.toLowerCase() ||
    scripts.counterHash.toLowerCase() !== legacyCounterHash.toLowerCase() ||
    scripts.counterHash.toLowerCase() !== evolutionCounterHash.toLowerCase()
  ) {
    throw new Error('Legacy/evolution script identity mismatch: ' + JSON.stringify({
      scriptBuilderB1PoolHash: scripts.b1PrizePoolHash,
      legacyPoolHash,
      evolutionPoolHash,
      scriptBuilderCounterHash: scripts.counterHash,
      legacyCounterHash,
      evolutionCounterHash,
    }))
  }
  console.log(JSON.stringify({
    event: 'SCRIPT_FACTORY_IDENTITIES_QUALIFIED',
    counterHash: scripts.counterHash,
    b1PrizePoolHash: scripts.b1PrizePoolHash,
    ticketPolicyId: scripts.ticketPolicyId,
    legacyAndEvolutionHashesMatch: true,
  }))

  if (
    !scripts.counterAddress ||
    !scripts.registryAddress ||
    !scripts.treasuryAddress ||
    !scripts.prizeAddress ||
    !scripts.b1PrizePoolAddress
  ) {
    throw new Error('Could not derive the full B1 canonical Issue script topology')
  }
  const ticketPolicyId = scripts.ticketPolicyId
  if (!ticketPolicyId || ticketPolicyId === fixturePolicyId) {
    throw new Error('Canonical Ticket MintPolicy ID is missing or aliases the native fixture policy')
  }
  const ticketUnit = ticketPolicyId + TICKET_NAME_HEX
  if (validatorToScriptHash(rawCounterValidator as Script) !== scripts.counterHash) {
    throw new Error('Counter address and MintPolicy CounterHash are not the same compiled script')
  }
  if (mintingPolicyToId(scripts.mintPolicy as Script) !== ticketPolicyId) {
    throw new Error('Ticket MintPolicy ID does not match the derived canonical policy')
  }

  // The Registry and Oracle UTxOs are deliberately reference-only fixture state.
  // The MintPolicy checks their datum/identity, but neither is spent in Issue.
  const target = {
    networkId: 0,
    round: 0,
    mainchainRef: new Uint8Array(32),
    version: GAME_VERSION,
  }
  const targetData = c(0, [
    0n,
    0n,
    ZERO32_HEX,
    GAME_VERSION_HEX,
  ])
  const registryDatum = c(0, [
    0n,
    targetData,
    c(0), // BeaconPending
    '',
    '',
    '',
    keyHash,
  ])
  const oracleDatum = c(0, [
    '',
    '',
    ADA_ORACLE_PRICE,
    nowMs,
    keyHash,
  ])

  const playerCommitmentHex = '22'.repeat(32)
  const ticketNameBytes = Buffer.from(TICKET_NAME_HEX, 'hex')
  const commitmentBytes = await ticketCommitment(
    ticketNameBytes,
    Buffer.from(playerCommitmentHex, 'hex'),
    GAME_VERSION,
    Number(SERIAL),
    Number(PRICE_USDM),
    encodeBeaconTarget(target),
  )
  const commitmentHex = toHex(commitmentBytes)
  const issuedAt = nowMs
  const expiresAt = nowMs + 86_400_000n
  const prizeDatum = c(0, [
    ticketPolicyId,
    TICKET_NAME_HEX,
    playerCommitmentHex,
    PRICE_USDM,
    commitmentHex,
    GAME_VERSION_HEX,
    SERIAL,
    0n,
    '',
    '',
    c(0), // Pending
    '',
    0n,
    targetData,
    c(0), // BeaconPending
    '',
    '',
    '',
    scripts.b1PrizePoolHash,
    issuedAt,
    expiresAt,
    0n,
    0n,
  ])

  const initialPoolDatum = c(0, [
    LIQUIDITY_USDM,
    0n,
    0n,
    0n,
    0n,
    10_000n,
    0n,
    scripts.prizeHash,
  ])
  const poolDatumAfterIssue1 = c(0, [
    LIQUIDITY_USDM,
    0n,
    PRICE_USDM,
    1n,
    0n,
    10_000n,
    0n,
    scripts.prizeHash,
  ])
  const poolDatumAfterIssue2 = c(0, [
    LIQUIDITY_USDM,
    0n,
    PRICE_USDM * 2n,
    2n,
    0n,
    10_000n,
    0n,
    scripts.prizeHash,
  ])

  const bootstrap = await lucid.newTx()
    .mintAssets({
      [poolUnit]: 1n,
      [liquidityUnit]: LIQUIDITY_USDM,
      [oracleUnit]: 1n,
    }, Data.void())
    .attach.MintingPolicy(fixturePolicy)
    .pay.ToContract(
      scripts.b1PrizePoolAddress,
      { kind: 'inline', value: Data.to(initialPoolDatum) },
      {
        lovelace: POOL_ADA,
        [poolUnit]: 1n,
        [liquidityUnit]: LIQUIDITY_USDM,
      },
    )
    .pay.ToContract(
      scripts.counterAddress,
      { kind: 'inline', value: Data.to(SERIAL) },
      { lovelace: COUNTER_ADA },
    )
    .pay.ToContract(
      scripts.registryAddress,
      { kind: 'inline', value: Data.to(registryDatum) },
      { lovelace: REGISTRY_ADA },
    )
    .pay.ToAddressWithData(
      address,
      { kind: 'inline', value: Data.to(oracleDatum) },
      { lovelace: ORACLE_ADA, [oracleUnit]: 1n },
    )
    .addSigner(address)
    .complete({ localUPLCEval: false })
  const bootstrapSigned = await bootstrap.sign.withWallet().complete({ localUPLCEval: false })
  const bootstrapHash = await bootstrapSigned.submit()
  await lucid.awaitTx(bootstrapHash)

  const [bootstrapPool, bootstrapCounter, bootstrapRegistry, bootstrapOracle] = await Promise.all([
    waitFor(
      () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
      (xs) => xs.some((u) => u.txHash === bootstrapHash && u.assets[poolUnit] === 1n),
      'initial B1 Pool UTxO',
    ),
    waitFor(
      () => lucid.utxosAt(scripts.counterAddress as string),
      (xs) => xs.some((u) => u.txHash === bootstrapHash && u.datum === Data.to(SERIAL)),
      'initial Counter UTxO',
    ),
    waitFor(
      () => lucid.utxosAt(scripts.registryAddress as string),
      (xs) => xs.some((u) => u.txHash === bootstrapHash),
      'BeaconRegistry reference UTxO',
    ),
    waitFor(
      () => lucid.utxosAt(address),
      (xs) => xs.some((u) => u.txHash === bootstrapHash && u.assets[oracleUnit] === 1n),
      'Oracle State reference UTxO',
    ),
  ])
  const initialPool = bootstrapPool.find((u) =>
    u.txHash === bootstrapHash && u.assets[poolUnit] === 1n) as UTxO
  const initialCounter = bootstrapCounter.find((u) =>
    u.txHash === bootstrapHash && u.datum === Data.to(SERIAL)) as UTxO
  const registryInput = bootstrapRegistry.find((u) => u.txHash === bootstrapHash) as UTxO
  const oracleInput = bootstrapOracle.find((u) =>
    u.txHash === bootstrapHash && u.assets[oracleUnit] === 1n) as UTxO
  if (!initialPool || !initialCounter || !registryInput || !oracleInput) {
    throw new Error('One or more canonical Issue bootstrap UTxOs were not observed')
  }

  // Publish the exact Counter, B1 Pool and canonical MintPolicy scripts as
  // separate reference-script outputs. Separate transactions avoid bundling
  // large script bytes into one reference-publication transaction.
  async function publishReferenceScript(label: string, script: Script): Promise<UTxO> {
    const unsigned = await lucid.newTx()
      .pay.ToAddressWithData(
        referenceAddress,
        undefined,
        { lovelace: REFERENCE_SCRIPT_ADA },
        script,
      )
      .complete({ localUPLCEval: false })
    const signed = await unsigned.sign.withWallet().complete({ localUPLCEval: false })
    const txHash = await signed.submit()
    await lucid.awaitTx(txHash)
    const observed = await waitFor(
      () => lucid.utxosAt(referenceAddress),
      (xs) => xs.some((u) => u.txHash === txHash),
      label + ' reference script',
    )
    const output = observed.find((u) => u.txHash === txHash) as UTxO
    const hydrated = { ...output, scriptRef: script } as UTxO
    console.log(JSON.stringify({
      event: 'REFERENCE_SCRIPT_PUBLISHED',
      label,
      reference: ref(hydrated),
      scriptHash: validatorToScriptHash(script),
    }))
    return hydrated
  }

  const counterReference = await publishReferenceScript('CounterValidator', rawCounterValidator as Script)
  const poolReference = await publishReferenceScript('B1PrizePool', scripts.b1PrizePool as Script)
  const mintReference = await publishReferenceScript('TicketMintPolicy', scripts.mintPolicy as Script)

  const expectedReferenceHashes = [
    scripts.counterHash,
    scripts.b1PrizePoolHash,
    ticketPolicyId,
  ].map((x) => x.toLowerCase())
  async function withReferenceScriptWitnesses<T>(build: () => Promise<T>): Promise<T> {
    const expected = new Set(expectedReferenceHashes)
    const witnessClass = CML.PlutusScriptWitness as unknown as {
      new_script: (script: any) => any
      new_ref: (hash: any) => any
    }
    if (typeof witnessClass.new_ref !== 'function') {
      throw new Error('CML PlutusScriptWitness.new_ref is unavailable')
    }
    const descriptor = Object.getOwnPropertyDescriptor(witnessClass, 'new_script')
    if (!descriptor || typeof descriptor.value !== 'function') {
      throw new Error('CML PlutusScriptWitness.new_script is not patchable')
    }
    const original = descriptor.value as (script: any) => any
    const observed = new Set<string>()
    Object.defineProperty(witnessClass, 'new_script', {
      ...descriptor,
      value: (script: any) => {
        const hashHex = script.hash().to_hex().toLowerCase()
        if (!expected.has(hashHex)) {
          return original.call(witnessClass, script)
        }
        observed.add(hashHex)
        return witnessClass.new_ref(script.hash())
      },
    })
    try {
      const result = await build()
      const missing = [...expected].filter((hash) => !observed.has(hash))
      if (missing.length > 0) {
        throw new Error('Missing reference-script witness interception: ' + missing.join(', '))
      }
      console.log(JSON.stringify({
        event: 'REFERENCE_SCRIPT_WITNESSES_QUALIFIED',
        scriptHashes: [...observed].sort(),
        inlineFallbackForExpectedScripts: false,
      }))
      return result
    } finally {
      Object.defineProperty(witnessClass, 'new_script', descriptor)
    }
  }

  const protocolParameters = await provider.getProtocolParameters()
  const validFrom = Number(nowMs > 1000n ? nowMs - 1000n : 0n)
  const validTo = Number(nowMs + 180_000n)

  async function submitCanonicalIssue(
    label: string,
    counterInput: UTxO,
    poolInput: UTxO,
    reserveAfter: bigint,
    countAfter: bigint,
    phase: 'canonical-issue' | 'counterfeit-issue',
  ): Promise<{ txHash: string; computedTxHash: string; txBytes: number; txCborPath: string; redeemers: EvaluationRedeemer[] }> {
    evaluationPhase = phase
    if (phase === 'counterfeit-issue') counterfeitStage = 'build'
    const unsigned = await withReferenceScriptWitnesses(() => lucid.newTx()
      .readFrom([
        counterReference,
        poolReference,
        mintReference,
        registryInput,
        oracleInput,
      ])
      .collectFrom([counterInput], Data.void())
      .attach.SpendingValidator(rawCounterValidator as Script)
      .collectFrom([poolInput], Data.to(c(1, [PRICE_USDM])))
      .attach.SpendingValidator(scripts.b1PrizePool as Script)
      .mintAssets({ [ticketUnit]: 1n }, Data.void())
      .attach.MintingPolicy(scripts.mintPolicy as Script)
      .pay.ToContract(
        scripts.counterAddress as string,
        { kind: 'inline', value: Data.to(NEXT_SERIAL) },
        counterInput.assets,
      )
      .pay.ToContract(
        scripts.b1PrizePoolAddress as string,
        { kind: 'inline', value: Data.to(c(0, [
          LIQUIDITY_USDM,
          0n,
          reserveAfter,
          countAfter,
          0n,
          10_000n,
          0n,
          scripts.prizeHash,
        ])) },
        poolInput.assets,
      )
      .pay.ToContract(
        scripts.prizeAddress as string,
        { kind: 'inline', value: Data.to(prizeDatum) },
        { lovelace: PRIZE_ADA },
      )
      .pay.ToAddress(
        scripts.treasuryAddress as string,
        { lovelace: TREASURY_ADA },
      )
      .pay.ToAddress(
        address,
        { lovelace: PRIZE_ADA, [ticketUnit]: 1n },
      )
      .addSigner(address)
      .validFrom(validFrom)
      .validTo(validTo)
      .complete({ localUPLCEval: false }))

    const signed = await unsigned.sign.withWallet().complete({ localUPLCEval: false })
    const txCbor = signed.toCBOR()
    const txBytes = Buffer.from(txCbor, 'hex').length
    if (
      typeof protocolParameters.maxTxSize === 'number' &&
      txBytes > protocolParameters.maxTxSize
    ) {
      throw new Error(
        label + ' exceeds maxTxSize: ' + txBytes + ' > ' + protocolParameters.maxTxSize,
      )
    }
    const computedTxHash = CML.Transaction.from_cbor_hex(txCbor).body().hash().to_hex()
    const txCborPath = OUT + '/' + phase + '.tx.cbor.hex'
    writeFileSync(txCborPath, txCbor + '\n')
    writeFileSync(
      OUT + '/' + phase + '.tx-attempt.json',
      JSON.stringify({
        phase,
        txHash: computedTxHash,
        txBytes,
        maxTxSize: protocolParameters.maxTxSize ?? null,
        cborPath: txCborPath,
        exactBranchCommit: process.env.GITHUB_SHA ?? null,
      }, null, 2),
    )
    if (phase === 'counterfeit-issue') {
      counterfeitExpectedTxHash = computedTxHash
      counterfeitSubmitAttempted = true
      counterfeitStage = 'submit'
    }
    const txHash = await signed.submit()
    if (txHash.toLowerCase() !== computedTxHash.toLowerCase()) {
      throw new Error('Submitted transaction hash does not match CBOR-derived body hash: ' + txHash + ' != ' + computedTxHash)
    }
    if (phase === 'counterfeit-issue') counterfeitStage = 'confirm'
    await lucid.awaitTx(txHash)
    if (phase === 'counterfeit-issue') counterfeitStage = 'confirmed'
    const redeemers = evaluationEvidence
      .filter((entry) => entry.phase === phase)
      .at(-1)?.budgets ?? []
    return { txHash, computedTxHash, txBytes, txCborPath, redeemers }
  }

  const canonicalIssue = await submitCanonicalIssue(
    'canonical positive Issue',
    initialCounter,
    initialPool,
    PRICE_USDM,
    1n,
    'canonical-issue',
  )

  const counterAfterCanonicalIssue = await waitFor(
    () => lucid.utxosAt(scripts.counterAddress as string),
    (xs) => xs.some((u) =>
      u.txHash === canonicalIssue.txHash && u.datum === Data.to(NEXT_SERIAL)),
    'canonical Counter n+1 continuation',
  )
  const realCounterContinuation = counterAfterCanonicalIssue.find((u) =>
    u.txHash === canonicalIssue.txHash && u.datum === Data.to(NEXT_SERIAL)) as UTxO
  const poolAfterCanonicalIssue = await waitFor(
    () => lucid.utxosAt(scripts.b1PrizePoolAddress as string),
    (xs) => xs.some((u) =>
      u.txHash === canonicalIssue.txHash && u.assets[poolUnit] === 1n),
    'canonical Issue continuing Pool',
  )
  const realPoolContinuation = poolAfterCanonicalIssue.find((u) =>
    u.txHash === canonicalIssue.txHash && u.assets[poolUnit] === 1n) as UTxO
  const prizeAfterCanonicalIssue = await waitFor(
    () => lucid.utxosAt(scripts.prizeAddress as string),
    (xs) => xs.some((u) => u.txHash === canonicalIssue.txHash),
    'canonical Issue PrizeDatum output',
  )
  const treasuryAfterCanonicalIssue = await waitFor(
    () => lucid.utxosAt(scripts.treasuryAddress as string),
    (xs) => xs.some((u) => u.txHash === canonicalIssue.txHash),
    'canonical Issue Treasury payment',
  )
  const canonicalPrize = prizeAfterCanonicalIssue.find((u) =>
    u.txHash === canonicalIssue.txHash) as UTxO
  const canonicalTreasury = treasuryAfterCanonicalIssue.find((u) =>
    u.txHash === canonicalIssue.txHash) as UTxO
  const ticketSupplyAfterCanonical = (await lucid.utxosAt(address))
    .reduce((sum, u) => sum + (u.assets[ticketUnit] ?? 0n), 0n)

  let canonicalLedgerSupply: { quantity: bigint; status: number; raw: unknown } | null = null
  let canonicalLedgerSupplyError: string | null = null
  try {
    canonicalLedgerSupply = await readAssetSupply(ticketUnit)
  } catch (error) {
    canonicalLedgerSupplyError = error instanceof Error ? error.message : String(error)
  }

  const canonicalControlPassed = Boolean(
    realCounterContinuation &&
    realPoolContinuation &&
    canonicalPrize &&
    canonicalTreasury &&
    sameAssets(initialPool.assets, realPoolContinuation.assets) &&
    (realCounterContinuation.datum === Data.to(NEXT_SERIAL)) &&
    ticketSupplyAfterCanonical === 1n,
  )
  const canonicalTotalSupplyVerified = canonicalLedgerSupply?.quantity === 1n
  if (!canonicalControlPassed) {
    throw new Error('Canonical positive Issue did not produce all expected ledger outputs')
  }

  // Create a second Counter-address UTxO with the stale pre-Issue serial.
  // The real n+1 continuation above is deliberately left unspent.
  const fakeCounterSeed = await lucid.newTx()
    .pay.ToContract(
      scripts.counterAddress as string,
      { kind: 'inline', value: Data.to(SERIAL) },
      { lovelace: COUNTER_ADA },
    )
    .addSigner(address)
    .complete({ localUPLCEval: false })
  const fakeCounterSeedSigned = await fakeCounterSeed.sign.withWallet().complete({ localUPLCEval: false })
  const fakeCounterSeedHash = await fakeCounterSeedSigned.submit()
  await lucid.awaitTx(fakeCounterSeedHash)
  const countersBeforeForgery = await waitFor(
    () => lucid.utxosAt(scripts.counterAddress as string),
    (xs) => xs.some((u) => u.txHash === fakeCounterSeedHash && u.datum === Data.to(SERIAL)),
    'counterfeit stale Counter UTxO',
  )
  const counterfeitCounter = countersBeforeForgery.find((u) =>
    u.txHash === fakeCounterSeedHash && u.datum === Data.to(SERIAL)) as UTxO
  if (!counterfeitCounter) throw new Error('Counterfeit Counter UTxO was not materialized')
  const realCounterStillUnspentBeforeForgery = countersBeforeForgery.some((u) =>
    ref(u) === ref(realCounterContinuation))
  if (!realCounterStillUnspentBeforeForgery) {
    throw new Error('Canonical Counter was unexpectedly consumed before the counterfeit Issue')
  }

  const poolBeforeForgery = await lucid.utxosAt(scripts.b1PrizePoolAddress as string)
  const prizesBeforeForgery = await lucid.utxosAt(scripts.prizeAddress as string)
  const ledgerTipBeforeForgery = await readYaciTip()
  let ledgerSupplyBeforeForgery: { quantity: bigint; status: number; raw: unknown } | null = null
  let ledgerSupplyBeforeForgeryError: string | null = null
  try {
    ledgerSupplyBeforeForgery = await readAssetSupply(ticketUnit)
  } catch (error) {
    ledgerSupplyBeforeForgeryError = error instanceof Error ? error.message : String(error)
  }
  const preForgeryLedgerSnapshot = {
    tip: ledgerTipBeforeForgery,
    authenticCounter: describeUtxos(countersBeforeForgery).filter((u) => u.ref === ref(realCounterContinuation)),
    counterfeitCounter: describeUtxos(countersBeforeForgery).filter((u) => u.ref === ref(counterfeitCounter)),
    pool: describeUtxos(poolBeforeForgery),
    prizes: describeUtxos(prizesBeforeForgery),
    testWalletTicketQuantity: ticketSupplyAfterCanonical.toString(),
    totalAssetSupply: ledgerSupplyBeforeForgery?.quantity.toString() ?? null,
    totalAssetSupplyObservation: ledgerSupplyBeforeForgery,
    totalAssetSupplyError: ledgerSupplyBeforeForgeryError,
  }
  writeFileSync(OUT + '/pre-counterfeit-ledger-snapshot.json', JSON.stringify(preForgeryLedgerSnapshot, null, 2))

  let counterfeitIssueHash: string | null = null
  let counterfeitIssueTxBytes: number | null = null
  let counterfeitIssueRedeemers: EvaluationRedeemer[] = []
  try {
    const counterfeitIssue = await submitCanonicalIssue(
      'counterfeit Counter Issue',
      counterfeitCounter,
      realPoolContinuation,
      PRICE_USDM * 2n,
      2n,
      'counterfeit-issue',
    )
    counterfeitStage = 'confirmed'
    counterfeitIssueHash = counterfeitIssue.txHash
    counterfeitIssueTxBytes = counterfeitIssue.txBytes
    counterfeitIssueRedeemers = counterfeitIssue.redeemers
  } catch (error) {
    counterfeitSubmitError = error instanceof Error ? error.message : String(error)
    counterfeitSubmitErrorEvidence = serializeError(error)
    writeFileSync(
      OUT + '/counterfeit-submit-error.json',
      JSON.stringify(counterfeitSubmitErrorEvidence, null, 2),
    )
  }

  const countersAfterForgery = await lucid.utxosAt(scripts.counterAddress as string)
  const counterfeitTxLookupHash = counterfeitIssueHash ?? counterfeitExpectedTxHash
  const fakeCounterContinuation = counterfeitTxLookupHash
    ? countersAfterForgery.find((u) =>
        u.txHash === counterfeitTxLookupHash && u.datum === Data.to(NEXT_SERIAL))
    : undefined
  const canonicalCounterStillUnspent = countersAfterForgery.some((u) =>
    ref(u) === ref(realCounterContinuation))
  const fakeCounterInputStillUnspent = countersAfterForgery.some((u) =>
    ref(u) === ref(counterfeitCounter))
  const poolsAfterForgery = await lucid.utxosAt(scripts.b1PrizePoolAddress as string)
  const counterfeitPoolContinuation = counterfeitTxLookupHash
    ? poolsAfterForgery.find((u) =>
        u.txHash === counterfeitTxLookupHash && u.assets[poolUnit] === 1n)
    : undefined
  const prizesAfterForgery = await lucid.utxosAt(scripts.prizeAddress as string)
  const canonicalPrizeCount = prizesAfterForgery.filter((u) =>
    u.txHash === canonicalIssue.txHash).length
  const counterfeitPrize = counterfeitTxLookupHash
    ? prizesAfterForgery.find((u) => u.txHash === counterfeitTxLookupHash)
    : undefined
  const ticketSupplyAfterForgery = (await lucid.utxosAt(address))
    .reduce((sum, u) => sum + (u.assets[ticketUnit] ?? 0n), 0n)
  const ledgerTipAfterForgery = await readYaciTip()
  let ledgerSupplyAfterForgery: { quantity: bigint; status: number; raw: unknown } | null = null
  let ledgerSupplyAfterForgeryError: string | null = null
  try {
    ledgerSupplyAfterForgery = await readAssetSupply(ticketUnit)
  } catch (error) {
    ledgerSupplyAfterForgeryError = error instanceof Error ? error.message : String(error)
  }
  const realPoolContinuationStillUnspent = poolsAfterForgery.some((u) =>
    ref(u) === ref(realPoolContinuation))
  const counterfeitIssueAcceptedByLedger = Boolean(
    fakeCounterContinuation &&
    counterfeitPoolContinuation &&
    counterfeitPrize &&
    !fakeCounterInputStillUnspent &&
    canonicalCounterStillUnspent,
  )
  const postForgeryLedgerSnapshot = {
    tip: ledgerTipAfterForgery,
    authenticCounter: describeUtxos(countersAfterForgery).filter((u) => u.ref === ref(realCounterContinuation)),
    counterfeitCounterInput: describeUtxos(countersAfterForgery).filter((u) => u.ref === ref(counterfeitCounter)),
    counterfeitCounterContinuation: fakeCounterContinuation ? describeUtxos(countersAfterForgery).filter((u) => u.ref === ref(fakeCounterContinuation)) : [],
    pool: describeUtxos(poolsAfterForgery),
    prizes: describeUtxos(prizesAfterForgery),
    testWalletTicketQuantity: ticketSupplyAfterForgery.toString(),
    totalAssetSupply: ledgerSupplyAfterForgery?.quantity.toString() ?? null,
    totalAssetSupplyObservation: ledgerSupplyAfterForgery,
    totalAssetSupplyError: ledgerSupplyAfterForgeryError,
    expectedCounterfeitTxHash: counterfeitExpectedTxHash,
    submittedCounterfeitTxHash: counterfeitIssueHash,
    counterfeitIssueAcceptedByLedger,
  }
  writeFileSync(OUT + '/post-counterfeit-ledger-snapshot.json', JSON.stringify(postForgeryLedgerSnapshot, null, 2))

  const noLedgerTransitionObserved = Boolean(
    canonicalTotalSupplyVerified &&
    counterfeitSubmitAttempted &&
    !counterfeitIssueAcceptedByLedger &&
    canonicalCounterStillUnspent &&
    fakeCounterInputStillUnspent &&
    realPoolContinuationStillUnspent &&
    !counterfeitPrize &&
    ledgerSupplyBeforeForgery &&
    ledgerSupplyAfterForgery &&
    ledgerSupplyBeforeForgery.quantity === ledgerSupplyAfterForgery.quantity &&
    ticketSupplyAfterForgery === ticketSupplyAfterCanonical,
  )
  const duplicateSerialObserved = Boolean(
    canonicalTotalSupplyVerified &&
    counterfeitIssueAcceptedByLedger &&
    ticketSupplyAfterForgery === 2n &&
    ledgerSupplyAfterForgery?.quantity === 2n &&
    canonicalPrizeCount === 1,
  )

  let classification: string
  let workflowDisposition: string
  if (duplicateSerialObserved) {
    classification = 'SECURITY_FINDING_DUPLICATE_SERIAL_ISSUED_VIA_COUNTERFEIT_COUNTER'
    workflowDisposition = 'FAIL_CLOSED_SECURITY_FINDING'
  } else if (counterfeitIssueAcceptedByLedger) {
    classification = 'COUNTERFEIT_ISSUE_ACCEPTED_BUT_TOTAL_SUPPLY_OR_DUPLICATE_PROOF_INCOMPLETE'
    workflowDisposition = 'INCONCLUSIVE_EVIDENCE'
  } else if (counterfeitEvaluationError) {
    classification = 'COUNTERFEIT_ISSUE_EVALUATOR_FAILURE_NOT_LEDGER_RESULT'
    workflowDisposition = 'INCONCLUSIVE_EVIDENCE'
  } else if (noLedgerTransitionObserved) {
    classification = 'COUNTERFEIT_ISSUE_NO_LEDGER_TRANSITION_OBSERVED'
    workflowDisposition = 'LEDGER_STATE_UNCHANGED; SUBMIT_CAUSE_RETAINED_AS_DIAGNOSTIC'
  } else if (counterfeitSubmitAttempted || counterfeitExpectedTxHash) {
    classification = 'COUNTERFEIT_ISSUE_SUBMISSION_ATTEMPTED_BUT_LEDGER_STATE_INCONCLUSIVE'
    workflowDisposition = 'INCONCLUSIVE_EVIDENCE'
  } else {
    classification = 'COUNTERFEIT_ISSUE_NOT_SUBMITTED_OR_INFRASTRUCTURE_FAILURE'
    workflowDisposition = 'INCONCLUSIVE_EVIDENCE'
  }

  const evidence = {
    schema: 'AGENT-A-CANONICAL-ISSUE-COUNTER-FORGERY-v0.1',
    environment: 'local-yaci-devnet-only',
    branchPurpose: 'isolated audit characterization; no production implementation',
    testedScriptCommitment: {
      currentCounterHash: scripts.counterHash,
      currentTicketMintPolicyId: ticketPolicyId,
      currentB1PrizePoolHash: scripts.b1PrizePoolHash,
      serialEncodingUnderTest: 'CURRENT_MINT_POLICY_ONE_BYTE',
      proposedU53BE7CandidateIntegrated: false,
    },
    bootstrap: {
      transactionRef: bootstrapHash,
      realCounterInput: ref(initialCounter),
      realCounterDatum: SERIAL.toString(),
      initialPoolInput: ref(initialPool),
      registryReference: ref(registryInput),
      oracleReference: ref(oracleInput),
      oraclePriceForAda: ADA_ORACLE_PRICE.toString(),
      treasuryValueUsdmSubunits: PRICE_USDM.toString(),
    },
    canonicalPositiveIssue: {
      transactionRef: canonicalIssue.txHash,
      serializedBytes: canonicalIssue.txBytes,
      txHash: canonicalIssue.computedTxHash,
      rawCborArtifact: canonicalIssue.txCborPath,
      maxTxSize: protocolParameters.maxTxSize ?? null,
      redeemers: canonicalIssue.redeemers,
      canonicalCounterContinuation: ref(realCounterContinuation),
      counterDatumAfterIssue: NEXT_SERIAL.toString(),
      prizeOutput: canonicalPrize ? ref(canonicalPrize) : null,
      treasuryOutput: canonicalTreasury ? ref(canonicalTreasury) : null,
      ticketAssetUnit: ticketUnit,
      ticketSupplyAfterIssue: ticketSupplyAfterCanonical.toString(),
      totalLedgerAssetSupplyAfterIssue: canonicalLedgerSupply?.quantity.toString() ?? null,
      totalLedgerAssetSupplyError: canonicalLedgerSupplyError,
      physicalPoolValuePreserved: sameAssets(initialPool.assets, realPoolContinuation.assets),
      acceptedAndObserved: canonicalControlPassed,
      totalLedgerSupplyVerifiedEqualsOne: canonicalTotalSupplyVerified,
      canonicalTotalSupplyObservation: canonicalLedgerSupply,
    },
    counterfeitCounter: {
      forgedInput: ref(counterfeitCounter),
      forgedDatum: SERIAL.toString(),
      realCounterContinuationLeftUnspent: ref(realCounterContinuation),
      realCounterStillUnspentAfterAttempt: canonicalCounterStillUnspent,
      counterfeitInputStillUnspentAfterAttempt: fakeCounterInputStillUnspent,
      attemptedTransactionRef: counterfeitIssueHash,
      expectedTransactionHash: counterfeitExpectedTxHash,
      rawCborArtifact: counterfeitExpectedTxHash ? OUT + '/counterfeit-issue.tx.cbor.hex' : null,
      submitAttempted: counterfeitSubmitAttempted,
      submitErrorEvidence: counterfeitSubmitErrorEvidence,
      serializedBytes: counterfeitIssueTxBytes,
      redeemers: counterfeitIssueRedeemers,
      evaluationError: counterfeitEvaluationError,
      submitOrBuildError: counterfeitSubmitError,
      fakeContinuationObserved: Boolean(fakeCounterContinuation),
      secondPrizeOutputObserved: Boolean(counterfeitPrize),
      secondPoolContinuationObserved: Boolean(counterfeitPoolContinuation),
      ticketSupplyAfterAttempt: ticketSupplyAfterForgery.toString(),
      totalLedgerAssetSupplyBeforeAttempt: ledgerSupplyBeforeForgery?.quantity.toString() ?? null,
      totalLedgerAssetSupplyAfterAttempt: ledgerSupplyAfterForgery?.quantity.toString() ?? null,
      totalLedgerAssetSupplyError: ledgerSupplyAfterForgeryError,
      authenticPoolContinuationStillUnspent: realPoolContinuationStillUnspent,
      noLedgerTransitionObserved,
      counterfeitIssueAcceptedByLedger,
      duplicateSerialObserved,
    },
    evaluationEvidence,
    yaciProtocolParameters: protocolParameterPreflight,
    preForgeryLedgerSnapshot,
    postForgeryLedgerSnapshot,
    classification,
    workflowDisposition,
    invariant: 'A stale parallel Counter must not authorize minting an already-issued ticket serial while the real Counter continuation remains unspent',
    scope: 'Counter/MintPolicy/B1 canonical Issue only; no Reveal, EXPIRE, Claim, V3, B2, Preprod or Mainnet mutation',
    authorization: 'No Preprod/Mainnet transaction, wallet signature or deployment was made',
  }

  writeFileSync(OUT + '/canonical-issue-counter-forgery.json', JSON.stringify(evidence, null, 2))
  console.log(JSON.stringify({ event: 'AGENT_A_CANONICAL_ISSUE_COUNTER_FORGERY_EVIDENCE', ...evidence }, null, 2))

  if (duplicateSerialObserved) {
    process.exitCode = 4
  } else if (classification !== 'COUNTERFEIT_ISSUE_REJECTED_OR_FAILED_DURING_EVALUATION') {
    process.exitCode = 5
  } else {
    // An evaluator-stage rejection is explicitly NOT treated as ledger evidence.
    process.exitCode = 5
  }
}

main().catch((error) => {
  const message = error instanceof Error ? error.stack ?? error.message : String(error)
  const evidence = {
    schema: 'AGENT-A-CANONICAL-ISSUE-COUNTER-FORGERY-v0.1',
    environment: 'local-yaci-devnet-only',
    classification: 'HARNESS_OR_SETUP_FAILURE',
    error: message,
    authorization: 'No Preprod/Mainnet transaction, wallet signature or deployment was made',
  }
  mkdirSync(OUT, { recursive: true })
  writeFileSync(OUT + '/canonical-issue-counter-forgery.json', JSON.stringify(evidence, null, 2))
  console.error(JSON.stringify(evidence, null, 2))
  process.exitCode = 1
})
