/**
 * T3-AIKEN — real Yaci ledger boundary trace for the Aiken V3 B1 TicketIssued branch.
 *
 * Uses an isolated, explicitly synthetic 1:1 USDM fixture and paired Aiken V3
 * Prize + B1 Pool scripts. The native test mint policy is only a fixture; this
 * does not exercise production MintPolicy admission, EEV, or Preprod deployment.
 *
 * Expected result with 400,000 USDM subunits and price=100 subunits:
 *   Issues 1..8 accepted; Issue 9 rejected by the unchanged 500x solvency invariant.
 */
import {
  Constr, Data, Lucid, Blockfrost, getAddressDetails, scriptFromNative,
  mintingPolicyToId, validatorToScriptHash, validatorToAddress,
  applyParamsToScript as evolutionApplyParamsToScript,
  type Script, type UTxO,
} from '@lucid-evolution/lucid'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { buildScriptsFromLucid } from '../../src/loadValidator'
import { defaultPrizeTable } from '../../src/gameRules'

const API = 'http://127.0.0.1:8080/api/v1'
const SEED = 'test test test test test test test test test test test test test test test test test test test test test test test sauce'
const PRICE_USDM = 100n
const LIQUIDITY_USDM = 400_000n
const POOL_TOKEN_NAME_HEX = '504f4f4c'
const ORACLE_TOKEN_NAME_HEX = '4f5241434c45'
const GAME_VERSION = new TextEncoder().encode('V1')
const ZERO32 = new Uint8Array(32)
const OUT = 'audit/yaci-evidence'

function c(index: number, fields: any[] = []): any { return new Constr(index, fields) }
function ref(u: UTxO): string { return u.txHash + '#' + u.outputIndex }
function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value, (_k, v) => typeof v === 'bigint' ? v.toString() : v)).digest('hex')
}
function nativePolicy(keyHash: string): Script {
  return scriptFromNative({ type: 'all', scripts: [{ type: 'sig', keyHash }] } as any)
}
function poolDatum(prizeHash: string, liquidity: bigint, reserve: bigint, count: bigint): any {
  return c(0, [liquidity, 0n, reserve, count, 0n, 10_000n, 0n, prizeHash])
}
const wallet = JSON.parse(readFileSync('/tmp/immortal-yaci-test-wallet.json', 'utf8'))
const provider = new Blockfrost(API, '')
type EvaluationRedeemer = {
  redeemer_tag: string
  redeemer_index: number
  ex_units: { mem: number; steps: number }
}
type YaciEvaluationResult = {
  fault?: unknown
  result?: { EvaluationResult?: Record<string, { memory: number; steps: number }> }
  message?: string
}
const EX_UNITS_MARGIN_BPS = 100
const EX_UNITS_DENOMINATOR = 10_000n
let expectedNegativeIssueBuild = false
let usedPreviousBudgetForNegative = false
let lastValidIssueBudgets: EvaluationRedeemer[] | null = null

function withExUnitsMargin(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('Yaci returned invalid execution units: ' + String(value))
  }
  return Number(
    (BigInt(value) * (EX_UNITS_DENOMINATOR + BigInt(EX_UNITS_MARGIN_BPS))
      + EX_UNITS_DENOMINATOR - 1n) / EX_UNITS_DENOMINATOR,
  )
}

async function evaluateWithYaci(tx: string): Promise<EvaluationRedeemer[]> {
  const cbor = tx.startsWith('0x') ? tx.slice(2) : tx
  if (!/^[0-9a-fA-F]+$/.test(cbor) || cbor.length % 2 !== 0) {
    throw new Error('Yaci received invalid transaction CBOR: ' + cbor.slice(0, 80))
  }
  const response = await fetch(API + '/utils/txs/evaluate/utxos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cbor }),
  })
  const raw = await response.text()
  let parsed: YaciEvaluationResult
  try {
    parsed = JSON.parse(raw) as YaciEvaluationResult
  } catch {
    parsed = { message: raw }
  }
  if (!response.ok || parsed.fault || !parsed.result?.EvaluationResult) {
    throw new Error(
      `Yaci evaluation failed (HTTP ${response.status}): ${raw.slice(0, 2500)}`,
    )
  }
  return Object.entries(parsed.result.EvaluationResult).map(([pointer, data]) => {
    const [redeemer_tag, redeemer_index] = pointer.split(':')
    return {
      redeemer_tag,
      redeemer_index: Number(redeemer_index),
      ex_units: { mem: Number(data.memory), steps: Number(data.steps) },
    }
  })
}

const providerWithEvaluation = provider as Blockfrost & {
  evaluateTx: (tx: string, additionalUTxOs?: any[]) => Promise<EvaluationRedeemer[]>
}
providerWithEvaluation.evaluateTx = async (tx, _additionalUTxOs = []) => {
  try {
    const measured = await evaluateWithYaci(tx)
    const budgeted = measured.map((item) => ({
      ...item,
      ex_units: {
        mem: withExUnitsMargin(item.ex_units.mem),
        steps: withExUnitsMargin(item.ex_units.steps),
      },
    }))
    if (
      budgeted.length !== 1 ||
      budgeted[0].redeemer_tag !== 'spend' ||
      budgeted[0].redeemer_index !== 0
    ) {
      throw new Error('T3 expected one Pool spending redeemer at index 0; got ' + JSON.stringify(budgeted))
    }
    lastValidIssueBudgets = budgeted
    return budgeted
  } catch (error) {
    if (!expectedNegativeIssueBuild || !lastValidIssueBudgets) throw error
    usedPreviousBudgetForNegative = true
    console.log(JSON.stringify({
      event: 'T3_EXPECTED_NEGATIVE_REUSED_VALID_ISSUE_BUDGET',
      basis: 'latest Yaci-measured accepted Issue budget plus 1% margin',
      budgets: lastValidIssueBudgets,
      evaluationError: error instanceof Error ? error.message.slice(0, 1000) : String(error).slice(0, 1000),
    }))
    return lastValidIssueBudgets
  }
}
const latest = await (await fetch(API + '/blocks/latest')).json() as { slot: number; time: number }
if (!Number.isSafeInteger(latest.slot) || !Number.isSafeInteger(latest.time)) throw new Error('Yaci latest block lacks slot/time')
const lucid = await Lucid(providerWithEvaluation, 'Preprod', { slotConfig: { zeroTime: latest.time * 1000, zeroSlot: latest.slot, slotLength: 1000 } })
lucid.selectWallet.fromSeed(SEED)
const address = await lucid.wallet().address()
const keyHash = getAddressDetails(address).paymentCredential?.hash
if (!keyHash) throw new Error('test wallet has no payment key hash')
const testPolicy = nativePolicy(keyHash)
const testPolicyId = mintingPolicyToId(testPolicy)
const poolUnit = testPolicyId + POOL_TOKEN_NAME_HEX
const liquidityUnit = testPolicyId + '5553444d'
const scripts = buildScriptsFromLucid(
  { ...lucid, utils: { validatorToScriptHash, mintingPolicyToId, validatorToAddress: (script: Script) => validatorToAddress('Preprod', script) } } as any,
  defaultPrizeTable, keyHash, testPolicyId, ORACLE_TOKEN_NAME_HEX, testPolicyId, POOL_TOKEN_NAME_HEX,
)
// Replace only the synthetic fixture's legacy V2 Prize/Pool scripts with the
// exact paired Aiken V3 blueprint artifacts. Production factories and bindings
// remain untouched; no script is published to Preprod by this trace.
const aikenBlueprint = JSON.parse(readFileSync('poc/aiken-reveal-parity/plutus.json', 'utf8')) as {
  preamble?: { plutusVersion?: string }
  validators?: Array<{ title?: string; compiledCode?: string; hash?: string }>
}
if (aikenBlueprint.preamble?.plutusVersion !== 'v3') {
  throw new Error('T3 Aiken candidate requires a Plutus V3 blueprint')
}
const aikenPrizeMatches = (aikenBlueprint.validators ?? []).filter(
  (validator) => validator.title === 'reveal.pre_rich_reveal.spend',
)
const aikenPoolMatches = (aikenBlueprint.validators ?? []).filter(
  (validator) => validator.title?.endsWith('.pre_rich_b1_pool.spend'),
)
if (
  aikenPrizeMatches.length !== 1 ||
  !aikenPrizeMatches[0].compiledCode ||
  !aikenPrizeMatches[0].hash
) {
  throw new Error('T3 expected exactly one compiled Aiken Prize validator')
}
if (
  aikenPoolMatches.length !== 1 ||
  !aikenPoolMatches[0].compiledCode ||
  !aikenPoolMatches[0].hash
) {
  throw new Error('T3 expected exactly one compiled Aiken B1 Pool validator')
}
const aikenPrizeBlueprintScript = {
  type: 'PlutusV3',
  script: aikenPrizeMatches[0].compiledCode,
} as Script
if (
  validatorToScriptHash(aikenPrizeBlueprintScript).toLowerCase() !==
  aikenPrizeMatches[0].hash.toLowerCase()
) {
  throw new Error('T3 Aiken Prize blueprint hash mismatch')
}
const aikenPoolBlueprintScript = {
  type: 'PlutusV3',
  script: aikenPoolMatches[0].compiledCode,
} as Script
if (
  validatorToScriptHash(aikenPoolBlueprintScript).toLowerCase() !==
  aikenPoolMatches[0].hash.toLowerCase()
) {
  throw new Error('T3 Aiken B1 Pool blueprint hash mismatch')
}
const aikenPrizeScript = {
  type: 'PlutusV3',
  script: evolutionApplyParamsToScript(
    aikenPrizeMatches[0].compiledCode,
    [scripts.registryHash, testPolicyId, ORACLE_TOKEN_NAME_HEX, keyHash],
  ),
} as Script
const aikenPrizeHash = validatorToScriptHash(aikenPrizeScript).toLowerCase()
const aikenB1PoolScript = {
  type: 'PlutusV3',
  script: evolutionApplyParamsToScript(
    aikenPoolMatches[0].compiledCode,
    [
      aikenPrizeHash,
      testPolicyId,
      POOL_TOKEN_NAME_HEX,
      testPolicyId,
      ORACLE_TOKEN_NAME_HEX,
      keyHash,
    ],
  ),
} as Script
const aikenB1PoolHash = validatorToScriptHash(aikenB1PoolScript).toLowerCase()
const aikenPrizeScriptBytes = Buffer.from(aikenPrizeScript.script, 'hex').length
const aikenB1PoolScriptBytes = Buffer.from(aikenB1PoolScript.script, 'hex').length
if (aikenB1PoolScriptBytes > 16_384) {
  throw new Error('T3 Aiken B1 Pool script exceeds the Cardano transaction-size ceiling')
}
Object.assign(scripts, {
  prizeValidator: aikenPrizeScript,
  prizeHash: aikenPrizeHash,
  b1PrizePool: aikenB1PoolScript,
  b1PrizePoolHash: aikenB1PoolHash,
  prizeAddress: validatorToAddress('Preprod', aikenPrizeScript),
  b1PrizePoolAddress: validatorToAddress('Preprod', aikenB1PoolScript),
})
const aikenScriptEvidence = {
  backend: 'aiken-v3',
  plutusVersion: 'v3',
  prizeBlueprintTitle: aikenPrizeMatches[0].title,
  poolBlueprintTitle: aikenPoolMatches[0].title,
  prizeHash: aikenPrizeHash,
  poolHash: aikenB1PoolHash,
  prizeScriptBytes: aikenPrizeScriptBytes,
  poolScriptBytes: aikenB1PoolScriptBytes,
  authorityPolicyId: testPolicyId,
  authorityTokenNameHex: POOL_TOKEN_NAME_HEX,
  oracleStatePolicyId: testPolicyId,
  oracleStateTokenNameHex: ORACLE_TOKEN_NAME_HEX,
  oraclePublisherPkh: keyHash,
  localOnly: true,
}
console.log(JSON.stringify({ event: 'T3_AIKEN_V3_SCRIPTS_BOUND', ...aikenScriptEvidence }, null, 2))

if (!scripts.b1PrizePoolAddress || !scripts.prizeAddress || !scripts.b1PrizePoolHash) throw new Error('failed to derive B1 script addresses/hashes')

function prizeDatum(ticketNameHex: string, now: bigint): any {
  return c(0, [
    testPolicyId, ticketNameHex, '22'.repeat(32), PRICE_USDM,
    '33'.repeat(32), Buffer.from(GAME_VERSION).toString('hex'), 1n, 0n,
    '', '', c(0), '', 0n, c(0, [0n, 0n, Buffer.from(ZERO32).toString('hex'), Buffer.from(GAME_VERSION).toString('hex')]),
    c(1), '', '44'.repeat(32), Buffer.from(ZERO32).toString('hex'), scripts.b1PrizePoolHash,
    now, now + 86_400_000n, 0n, 0n,
  ])
}
mkdirSync(OUT, { recursive: true })
const now = BigInt(Date.now())
const bootstrap = await lucid.newTx()
  .mintAssets({ [poolUnit]: 1n, [liquidityUnit]: LIQUIDITY_USDM }, Data.void())
  .attach.MintingPolicy(testPolicy)
  .pay.ToContract(scripts.b1PrizePoolAddress, { kind: 'inline', value: Data.to(poolDatum(scripts.prizeHash, LIQUIDITY_USDM, 0n, 0n)) }, { lovelace: 10_000_000n, [poolUnit]: 1n, [liquidityUnit]: LIQUIDITY_USDM })
  .addSigner(address)
  .complete({ localUPLCEval: false })
const bootstrapSigned = await bootstrap.sign.withWallet().complete({ localUPLCEval: false })
const bootstrapHash = await bootstrapSigned.submit()
await lucid.awaitTx(bootstrapHash)
let poolUtxos = await lucid.utxosAt(scripts.b1PrizePoolAddress)
let pool = poolUtxos.find(u => u.assets[poolUnit] === 1n)
if (!pool) throw new Error('bootstrapped singleton Pool UTxO not found')
const initialPoolReference = ref(pool)
const accepted: Array<{ issue: number; txHash: string; poolRef: string; reserve: string; count: string }> = []
for (let issue = 1; issue <= 8; issue++) {
  const nameHex = '54335449434b4554' + issue.toString(16).padStart(2, '0')
  const ticketUnit = testPolicyId + nameHex
  const nextReserve = BigInt(issue) * PRICE_USDM
  const tx = await lucid.newTx()
    .collectFrom([pool], Data.to(c(1, [PRICE_USDM])))
    .attach.SpendingValidator(scripts.b1PrizePool)
    .mintAssets({ [ticketUnit]: 1n }, Data.void())
    .attach.MintingPolicy(testPolicy)
    .pay.ToContract(scripts.b1PrizePoolAddress, { kind: 'inline', value: Data.to(poolDatum(scripts.prizeHash, LIQUIDITY_USDM, nextReserve, BigInt(issue))) }, pool.assets)
    .pay.ToContract(scripts.prizeAddress, { kind: 'inline', value: Data.to(prizeDatum(nameHex, now + BigInt(issue))) }, { lovelace: 3_000_000n, [ticketUnit]: 1n })
    .addSigner(address)
    .complete({ localUPLCEval: false })
  const signed = await tx.sign.withWallet().complete({ localUPLCEval: false })
  const txHash = await signed.submit()
  await lucid.awaitTx(txHash)
  poolUtxos = await lucid.utxosAt(scripts.b1PrizePoolAddress)
  const next = poolUtxos.find(u => u.txHash === txHash && u.assets[poolUnit] === 1n)
  if (!next) throw new Error('Issue ' + issue + ' accepted but continuing Pool output was not observed')
  pool = next
  accepted.push({ issue, txHash, poolRef: ref(pool), reserve: nextReserve.toString(), count: String(issue) })
  console.log(JSON.stringify({ event: 'T3_ISSUE_ACCEPTED', ...accepted[accepted.length - 1] }))
}
if (pool.assets[liquidityUnit] !== LIQUIDITY_USDM) throw new Error('Pool physical fixture liquidity changed unexpectedly')
const ninthNameHex = '54335449434b4554' + '09'
const ninthTicketUnit = testPolicyId + ninthNameHex
let ninthRejected = false
let rejectionStage = ''
let rejectionError = ''
let ninthTxHash: string | null = null
try {
  expectedNegativeIssueBuild = true
  rejectionStage = 'build'
  const tx = await lucid.newTx()
    .collectFrom([pool], Data.to(c(1, [PRICE_USDM])))
    .attach.SpendingValidator(scripts.b1PrizePool)
    .mintAssets({ [ninthTicketUnit]: 1n }, Data.void())
    .attach.MintingPolicy(testPolicy)
    .pay.ToContract(scripts.b1PrizePoolAddress, { kind: 'inline', value: Data.to(poolDatum(scripts.prizeHash, LIQUIDITY_USDM, 9n * PRICE_USDM, 9n)) }, pool.assets)
    .pay.ToContract(scripts.prizeAddress, { kind: 'inline', value: Data.to(prizeDatum(ninthNameHex, now + 9n)) }, { lovelace: 3_000_000n, [ninthTicketUnit]: 1n })
    .addSigner(address)
    .complete({ localUPLCEval: false })
  rejectionStage = 'sign'
  const signed = await tx.sign.withWallet().complete({ localUPLCEval: false })
  rejectionStage = 'submit'
  ninthTxHash = await signed.submit()
  await lucid.awaitTx(ninthTxHash)
} catch (error) {
  ninthRejected = true
  rejectionError = error instanceof Error ? error.message : String(error)
}
if (!ninthRejected || rejectionStage !== 'submit') {
  throw new Error('T3 inconclusive: ninth Issue was not rejected during ledger submission; stage=' + rejectionStage + '; error=' + rejectionError)
}
const poolAfterNinthAttempt = await lucid.utxosAt(scripts.b1PrizePoolAddress)
if (!poolAfterNinthAttempt.some(u => ref(u) === ref(pool))) {
  throw new Error('T3 FAIL: Pool input was consumed; ninth Issue may have landed despite the reported error')
}
if (/execution went over budget|execution budget|budget (?:exceeded|exhausted)|execution units? (?:limit|budget)|exceeded.{0,30}budget/i.test(rejectionError)) {
  throw new Error('T3 inconclusive: ninth Issue failed due to execution budget, not a demonstrated solvency rejection: ' + rejectionError.slice(0, 1800))
}
if (!/PlutusFailure|PlutusV[123] script failed|failed script execution|validator failure|script failure|script failed/i.test(rejectionError)) {
  throw new Error('T3 inconclusive: rejection did not identify an on-chain script failure: ' + rejectionError.slice(0, 1800))
}
const evidence = {
  fixture: 'T3-AIKEN-V3-B1-TICKET-ISSUED-500X-BOUNDARY',
  backend: 'aiken-v3',
  plutusVersion: 'v3',
  scripts: aikenScriptEvidence,
  environment: 'local-yaci-devnet',
  scope: 'Paired Aiken V3 Prize + B1 Pool TicketIssued branch only; synthetic 1:1 USDM/native-policy fixture; production MintPolicy/economic admission, EEV and Preprod deployment not covered',
  bootstrapHash,
  testPolicyId,
  poolUnit,
  liquidityUnit,
  initialPoolReference,
  liquiditySubunits: LIQUIDITY_USDM.toString(),
  priceSubunits: PRICE_USDM.toString(),
  accepted,
  eighthExposureSubunits: (500n * 8n * PRICE_USDM).toString(),
  ninthExposureSubunits: (500n * 9n * PRICE_USDM).toString(),
  ninthRejected,
  rejectionStage,
  expectedNegativeBudgetFallbackUsed: usedPreviousBudgetForNegative,
  lastValidIssueBudgets,
  rejectionError,
  ninthTxHash,
  finalPoolReference: ref(pool),
  finalPoolAssets: Object.fromEntries(Object.entries(pool.assets).map(([k,v]) => [k, v.toString()])),
  evidenceDigest: hashJson({ scripts: aikenScriptEvidence, bootstrapHash, accepted, ninthRejected, rejectionStage, rejectionError, finalPool: ref(pool) }),
}
writeFileSync(OUT + '/ticket-issued-solvency-boundary-aiken-v3.json', JSON.stringify(evidence, null, 2))
console.log(JSON.stringify({ event: 'T3_BOUNDARY_EVIDENCE', ...evidence }, null, 2))
