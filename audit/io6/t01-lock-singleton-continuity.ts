/**
 * IO6 T01 — isolated local Yaci ledger trace.
 *
 * Scope: one-shot marker + canonical v0 initialization, per-marker successor,
 * two-lock isolation, invalid state-transition candidates, and ledger replay/
 * competing-spend classification.
 *
 * This trace uses only the ephemeral local-devnet wallet fixture. It refuses
 * to proceed unless the live local ledger exposes the complete Plutus V2
 * protocol cost model. It never uses Preprod/Mainnet endpoints or credentials.
 *
 * Profile, asset, right, mandate, custody, operation and evidence values in
 * this file are synthetic placeholders. A successful run is mechanics evidence
 * only; it does not adopt an IO6 profile, issue a right/mandate, qualify B1a/B1b,
 * or establish production readiness or end-to-end autonomy.
 */
import { createRequire } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..')
const CARDANO_INTEGRATION_DIR = resolve(REPO_ROOT, 'audit', 'cardano-integration')
const requireFromCardanoIntegration = createRequire(
  join(CARDANO_INTEGRATION_DIR, 'package.json'),
)
const lucidModulePath = process.env.IO6_T01_LUCID_PACKAGE
  ? resolve(process.env.IO6_T01_LUCID_PACKAGE)
  : requireFromCardanoIntegration.resolve('@lucid-evolution/lucid')
const lucidModule = await import(pathToFileURL(lucidModulePath).href)

const {
  applyParamsToScript,
  Blockfrost,
  Constr,
  Data,
  Lucid,
  mintingPolicyToId,
  validatorToAddress,
  validatorToScriptHash,
} = lucidModule

const API = (process.env.IO6_YACI_API ?? 'http://127.0.0.1:18080/api/v1').replace(/\/$/, '')
const ARTIFACT_DIR = resolve(
  process.env.IO6_T01_ARTIFACT_DIR ?? resolve(REPO_ROOT, 'plutus', 'out'),
)
const WALLET_CANDIDATES = [
  process.env.IO6_YACI_WALLET_PATH,
  join(tmpdir(), 'immortal-yaci-test-wallet.json'),
  '/tmp/immortal-yaci-test-wallet.json',
].filter((value) => typeof value === 'string' && value.length > 0)

const EXPECTED_PREPROD_PLUTUS_V2_COST_MODEL_LENGTH = 332
const REQUIRED_LOCK_LOVELACE = 6_000_000n
const TX_WAIT_ATTEMPTS = 45
const TX_WAIT_MS = 1_000

type WalletManifest = {
  purpose: string
  address: string
  seed: string
}

type YaciEvaluation = {
  redeemer_tag: string
  redeemer_index: number
  ex_units: { mem: number; steps: number }
}

type EvaluationResponse = {
  fault?: unknown
  result?: {
    EvaluationResult?: Record<string, { memory: number; steps: number }>
  }
  message?: string
}

function failSetup(code: string, message: string, details: Record<string, unknown> = {}): never {
  throw Object.assign(new Error(message), { code, details })
}

function bytes(value: string): string {
  return Buffer.from(value, 'utf8').toString('hex')
}

function rawBytes(value: number, length = 28): string {
  return Buffer.alloc(length, value).toString('hex')
}

function txOutRefData(utxo: { txHash: string; outputIndex: number }) {
  // Plutus TxOutRef = Constr 0 [TxId (Constr 0 [bytes]), output index].
  return new Constr(0, [
    new Constr(0, [utxo.txHash]),
    BigInt(utxo.outputIndex),
  ])
}

function lockDatumFields(args: {
  policyId: string
  tokenNameHex: string
  seed: { txHash: string; outputIndex: number }
  version: bigint
  profileLabel: string
  rightLabel: string
  mandateLabel: string
}) {
  const markerName = args.tokenNameHex.toLowerCase()
  return [
    args.policyId + markerName,                 // lockId = marker policy + marker name
    args.policyId,                             // marker policy
    markerName,                                // marker name
    txOutRefData(args.seed),                   // immutable genesis reference
    args.version,                              // monotonic lock version
    bytes(args.profileLabel),                  // synthetic profile id
    bytes('T01_TEST_ONLY_INITIAL_STATE'),       // generic T01 fixture state, not a production state
    0n,                                        // local Preprod-compatible network id for the devnet fixture
    rawBytes(0x22),                            // synthetic asset policy
    bytes('T01TEST'),                          // synthetic asset name
    bytes('T01_TEST_CUSTODY'),                 // synthetic custody reference
    bytes(args.rightLabel),                    // synthetic right id; no right is issued
    bytes(args.mandateLabel),                  // synthetic mandate id; no mandate is issued
    1n,                                        // fixture mandate version only
    rawBytes(0x33),                            // synthetic mandate hash
    bytes('T01_TEST_OPERATION'),               // synthetic operation id
    rawBytes(0x44, 32),                        // synthetic quantity-partition commitment
    0n,                                        // fixture event sequence
    rawBytes(0x55, 32),                        // synthetic evidence root
  ]
}

function asBigInt(value: unknown, label: string): bigint {
  if (typeof value === 'bigint') return value
  if (typeof value === 'number' && Number.isSafeInteger(value)) return BigInt(value)
  if (value && typeof value === 'object' && 'int' in value) {
    return BigInt(String((value as { int: unknown }).int))
  }
  failSetup('MALFORMED_DATUM', 'Invalid integer in IO6 lock datum: ' + label)
}

function asHex(value: unknown, label: string): string {
  if (typeof value === 'string') return value.toLowerCase()
  if (value && typeof value === 'object' && 'bytes' in value) {
    return String((value as { bytes: unknown }).bytes).toLowerCase()
  }
  failSetup('MALFORMED_DATUM', 'Invalid byte string in IO6 lock datum: ' + label)
}

function decodeTxOutRef(value: unknown): string {
  const ref = value as { index?: number; fields?: unknown[] }
  const txId = ref?.fields?.[0] as { index?: number; fields?: unknown[] } | undefined
  if (ref?.index !== 0 || !Array.isArray(ref.fields) || ref.fields.length !== 2 ||
      txId?.index !== 0 || !Array.isArray(txId.fields) || txId.fields.length !== 1) {
    failSetup('MALFORMED_DATUM', 'lockGenesisRef is not a canonical TxOutRef')
  }
  return asHex(txId.fields[0], 'lockGenesisRef.txId') + '#' +
    asBigInt(ref.fields[1], 'lockGenesisRef.outputIndex').toString()
}

function decodeLockDatum(utxo: { datum?: string }) {
  if (!utxo.datum) failSetup('MALFORMED_DATUM', 'Lock State output has no datum')
  const datum = Data.from(utxo.datum) as unknown as { index?: number; fields?: unknown[] }
  if (datum.index !== 0 || !Array.isArray(datum.fields) || datum.fields.length !== 19) {
    failSetup('MALFORMED_DATUM', 'Lock State datum is not the canonical 19-field T01 constructor')
  }
  return {
    lockId: asHex(datum.fields[0], 'lockId'),
    markerPolicy: asHex(datum.fields[1], 'markerPolicy'),
    markerName: asHex(datum.fields[2], 'markerName'),
    lockGenesisRef: decodeTxOutRef(datum.fields[3]),
    lockVersion: asBigInt(datum.fields[4], 'lockVersion'),
    profileId: asHex(datum.fields[5], 'profileId'),
    currentState: asHex(datum.fields[6], 'currentState'),
    networkId: asBigInt(datum.fields[7], 'networkId'),
    assetPolicy: asHex(datum.fields[8], 'assetPolicy'),
    assetName: asHex(datum.fields[9], 'assetName'),
    custodyRef: asHex(datum.fields[10], 'custodyRef'),
    rightId: asHex(datum.fields[11], 'rightId'),
    mandateId: asHex(datum.fields[12], 'mandateId'),
    mandateVersion: asBigInt(datum.fields[13], 'mandateVersion'),
    mandateHash: asHex(datum.fields[14], 'mandateHash'),
    operationId: asHex(datum.fields[15], 'operationId'),
    quantityPartitionHash: asHex(datum.fields[16], 'quantityPartitionHash'),
    eventSequence: asBigInt(datum.fields[17], 'eventSequence'),
    evidenceRoot: asHex(datum.fields[18], 'evidenceRoot'),
    datumHex: utxo.datum,
  }
}

async function getJson(path: string) {
  let response: Response
  try {
    response = await fetch(API + path, { method: 'GET' })
  } catch (error) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Local Yaci API is unreachable at ' + API + path, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
  const raw = await response.text()
  if (!response.ok) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Local Yaci GET ' + path + ' returned HTTP ' + response.status, {
      response: raw.slice(0, 4_000),
    })
  }
  try {
    return { value: JSON.parse(raw) as Record<string, any>, raw }
  } catch {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Local Yaci GET ' + path + ' returned malformed JSON', {
      response: raw.slice(0, 4_000),
    })
  }
}

async function preflightProtocolParameters() {
  // Use the canonical raw positional array. The named cost_models object may be
  // alphabetically keyed/reordered by some Blockfrost-compatible implementations.
  // This runner is explicitly Preprod-compatible: the currently qualified Preprod
  // profile carries 332 Plutus V2 entries. The ledger's initial V2 count is 175,
  // but PV10 testnets expanded the live model; accepting 175 here would be unsafe.
  const { value, raw } = await getJson('/epochs/latest/parameters')
  const v2 = value.cost_models_raw?.PlutusV2
  if (!Array.isArray(v2) || v2.length !== EXPECTED_PREPROD_PLUTUS_V2_COST_MODEL_LENGTH ||
      !v2.every((entry: unknown) => Number.isSafeInteger(entry))) {
    failSetup(
      'HARNESS_OR_SETUP_FAILURE',
      'Canonical raw Preprod Plutus V2 cost model is missing or malformed; expected exactly ' +
        EXPECTED_PREPROD_PLUTUS_V2_COST_MODEL_LENGTH + ' integer entries',
      {
        observedType: Array.isArray(v2) ? 'array' : typeof v2,
        observedLength: Array.isArray(v2) ? v2.length : null,
        protocolVersion: value.protocol_major_ver ?? value.protocolVersion ?? null,
        rawFieldPresent: Object.prototype.hasOwnProperty.call(value, 'cost_models_raw'),
      },
    )
  }
  return {
    protocolVersion: value.protocol_major_ver ?? value.protocolVersion ?? null,
    plutusV2CostModelLength: v2.length,
    rawProtocolParameters: raw,
  }
}

async function evaluateYaciTx(txCbor: string): Promise<YaciEvaluation[]> {
  const cbor = txCbor.startsWith('0x') ? txCbor.slice(2) : txCbor
  if (!/^[0-9a-fA-F]+$/.test(cbor) || cbor.length % 2 !== 0) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Yaci evaluator received invalid transaction CBOR')
  }

  let response: Response
  try {
    response = await fetch(API + '/utils/txs/evaluate/utxos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cbor }),
    })
  } catch (error) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Yaci transaction-evaluation endpoint is unreachable', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  const raw = await response.text()
  let parsed: EvaluationResponse
  try {
    parsed = JSON.parse(raw) as EvaluationResponse
  } catch {
    parsed = { message: raw }
  }

  if (!response.ok || parsed.fault || !parsed.result?.EvaluationResult) {
    const explicitPlutusFailure =
      /scriptfailure|scripterror|script(?:execution|evaluation|validation).{0,30}(?:fail|error|reject)|plutus.{0,30}(?:fail|error|reject)|phase.?2.{0,30}(?:fail|error|reject)|redeemer.{0,30}(?:fail|error|reject)/i
        .test(raw)

    if (explicitPlutusFailure) {
      throw Object.assign(
        new Error('Yaci explicitly reported a Plutus V2 validation failure: ' + raw.slice(0, 4_000)),
        {
          code: 'PLUTUS_V2_VALIDATION_FAILURE',
          details: { httpStatus: response.status, response: raw.slice(0, 4_000) },
        },
      )
    }

    failSetup(
      'HARNESS_OR_SETUP_FAILURE',
      'Yaci evaluation endpoint failed or returned no EvaluationResult; no validator rejection is inferred',
      {
        httpStatus: response.status,
        fault: parsed.fault ?? null,
        message: parsed.message ?? null,
        response: raw.slice(0, 4_000),
      },
    )
  }

  return Object.entries(parsed.result.EvaluationResult).map(([pointer, units]) => {
    const [redeemer_tag, index] = pointer.split(':')
    const margin = (value: number) => Math.ceil(Number(value) * 1.01)
    return {
      redeemer_tag,
      redeemer_index: Number(index),
      ex_units: {
        mem: margin(Number(units.memory)),
        steps: margin(Number(units.steps)),
      },
    }
  })
}

function delay(ms: number): Promise<void> {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms))
}

async function waitFor<T>(
  read: () => Promise<T>,
  predicate: (value: T) => boolean,
  label: string,
): Promise<T> {
  for (let attempt = 0; attempt < TX_WAIT_ATTEMPTS; attempt += 1) {
    const value = await read()
    if (predicate(value)) return value
    await delay(TX_WAIT_MS)
  }
  failSetup('HARNESS_OR_SETUP_FAILURE', 'Timed out waiting for ' + label)
}

function markerUtxos(utxos: any[], unit: string) {
  return utxos.filter((utxo) => BigInt(utxo.assets?.[unit] ?? 0n) === 1n)
}

function expectOneMarker(utxos: any[], unit: string, label: string) {
  const matches = markerUtxos(utxos, unit)
  if (matches.length !== 1) {
    failSetup('T01_ASSERTION_FAILURE', label + ' must have exactly one marker-bearing Lock State output', {
      unit,
      observed: matches.length,
    })
  }
  return matches[0]
}

function classifyScriptRejection(error: unknown, label: string) {
  const message = error instanceof Error ? error.message : String(error)
  const code = error && typeof error === 'object' && 'code' in error
    ? String((error as { code: unknown }).code)
    : ''

  if (code !== 'PLUTUS_V2_VALIDATION_FAILURE') {
    failSetup('HARNESS_OR_SETUP_FAILURE', label + ' did not produce explicit Plutus V2 rejection evidence', {
      error: message.slice(0, 4_000),
      observedCode: code || null,
    })
  }

  return {
    case: label,
    status: 'REJECTED',
    failureLayer: 'PLUTUS_V2_VALIDATION',
    error: message.slice(0, 2_000),
  }
}

function classifyLedgerConflict(error: unknown, label: string, failureLayer: string) {
  const message = error instanceof Error ? error.message : String(error)
  if (!/(bad.?inputs|utxo.{0,30}(?:spent|missing|not found|not present)|already.{0,20}(?:spent|consumed|used)|double.?spend|input.{0,30}(?:spent|missing|not found|conflict)|conflict)/i.test(message)) {
    failSetup('HARNESS_OR_SETUP_FAILURE', label + ' was rejected without explicit ledger input-conflict evidence', {
      error: message.slice(0, 4_000),
    })
  }

  return {
    status: 'REJECTED',
    failureLayer,
    error: message.slice(0, 2_000),
  }
}

async function loadLocalWallet(): Promise<WalletManifest> {
  const walletPath = WALLET_CANDIDATES.find((candidate) => existsSync(candidate))
  if (!walletPath) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Ephemeral local-devnet wallet fixture not found', {
      candidatesChecked: WALLET_CANDIDATES,
      hint: 'Create the repository local Yaci test wallet; never substitute a Preprod/Mainnet wallet.',
    })
  }

  let wallet: WalletManifest
  try {
    wallet = JSON.parse(readFileSync(walletPath, 'utf8')) as WalletManifest
  } catch (error) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Ephemeral local-devnet wallet manifest is unreadable', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  if (wallet.purpose !== 'ephemeral-local-devnet-only' || !wallet.address || !wallet.seed) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Wallet manifest is not explicitly marked local-devnet-only')
  }
  return wallet
}

async function main() {
  // This trace is deliberately local-only. Refuse non-loopback endpoints before
  // making even a read request, so a misconfigured environment cannot touch Preprod.
  const apiUrl = new URL(API)
  if (apiUrl.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(apiUrl.hostname)) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'IO6 T01 accepts only an HTTP loopback Yaci endpoint')
  }

  // Cost-model preflight is intentionally the first ledger request. No
  // transaction is built, signed or submitted before this succeeds.
  const protocol = await preflightProtocolParameters()

  const { value: latestBlock } = await getJson('/blocks/latest')
  if (!Number.isSafeInteger(latestBlock.slot) || latestBlock.slot < 0 ||
      !Number.isSafeInteger(latestBlock.time) || latestBlock.time <= 0) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Yaci latest-block response has no valid slot/time anchor')
  }

  const slotConfig = {
    zeroTime: latestBlock.time * 1_000,
    zeroSlot: latestBlock.slot,
    slotLength: 1_000,
  }

  const wallet = await loadLocalWallet()
  const provider = new Blockfrost(API, '') as any
  provider.evaluateTx = evaluateYaciTx

  const lucid = await Lucid(provider, 'Preprod', { slotConfig })
  lucid.selectWallet.fromSeed(wallet.seed)
  const walletAddress = await lucid.wallet().address()
  if (walletAddress !== wallet.address) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Local test wallet address does not match its wallet manifest')
  }

  const walletUtxos = await lucid.wallet().getUtxos()
  const seedUtxos = walletUtxos
    .filter((utxo: any) => BigInt(utxo.assets?.lovelace ?? 0n) >= 8_000_000n)
    .sort((left: any, right: any) => {
      const a = BigInt(left.assets.lovelace)
      const b = BigInt(right.assets.lovelace)
      return a > b ? -1 : a < b ? 1 : 0
    })
    .slice(0, 2)

  if (seedUtxos.length !== 2 ||
      seedUtxos[0].txHash === seedUtxos[1].txHash &&
      seedUtxos[0].outputIndex === seedUtxos[1].outputIndex) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Two distinct disposable local wallet seed UTxOs are required')
  }

  const lockValidatorEnvelope = JSON.parse(
    readFileSync(join(ARTIFACT_DIR, 'io6LockState.plutus.json'), 'utf8'),
  ) as { type?: string; cborHex?: string }
  const markerPolicyEnvelope = JSON.parse(
    readFileSync(join(ARTIFACT_DIR, 'io6LockMarkerMintPolicy.plutus.json'), 'utf8'),
  ) as { type?: string; cborHex?: string }

  if (lockValidatorEnvelope.type !== 'PlutusScriptV2' || !lockValidatorEnvelope.cborHex ||
      markerPolicyEnvelope.type !== 'PlutusScriptV2' || !markerPolicyEnvelope.cborHex) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'IO6 T01 Plutus V2 script artifacts are missing or malformed')
  }

  const lockValidator = { type: 'PlutusV2', script: lockValidatorEnvelope.cborHex }
  const lockScriptHash = validatorToScriptHash(lockValidator)
  const lockAddress = validatorToAddress('Preprod', lockValidator)

  const markerTokenNameA = '494f362d41' // UTF-8 "IO6-A"
  const markerTokenNameB = '494f362d42' // UTF-8 "IO6-B"

  function makeMarkerPolicy(seed: any, markerNameHex: string) {
    const factory = markerPolicyEnvelope.cborHex as string
    // TxOutRef is Constr 0 [TxId, Integer]; TxId itself is Constr 0 [bytes].
    // TokenName and ScriptHash are newtypes over BuiltinByteString, so their
    // Plutus Data representation is the raw bytes value, not Constr 0 [bytes].
    const script = applyParamsToScript(factory, [
      txOutRefData(seed),
      markerNameHex,
      lockScriptHash,
    ])
    const policy = { type: 'PlutusV2', script }
    const policyId = mintingPolicyToId(policy)
    return { policy, policyId, unit: policyId + markerNameHex }
  }

  const policyA = makeMarkerPolicy(seedUtxos[0], markerTokenNameA)
  const policyB = makeMarkerPolicy(seedUtxos[1], markerTokenNameB)
  const datumFieldsA0 = lockDatumFields({
    policyId: policyA.policyId,
    tokenNameHex: markerTokenNameA,
    seed: seedUtxos[0],
    version: 0n,
    profileLabel: 'T01_PROFILE_A_SYNTHETIC',
    rightLabel: 'T01_RIGHT_A_SYNTHETIC',
    mandateLabel: 'T01_MANDATE_A_SYNTHETIC',
  })
  const datumFieldsB0 = lockDatumFields({
    policyId: policyB.policyId,
    tokenNameHex: markerTokenNameB,
    seed: seedUtxos[1],
    version: 0n,
    profileLabel: 'T01_PROFILE_B_SYNTHETIC',
    rightLabel: 'T01_RIGHT_B_SYNTHETIC',
    mandateLabel: 'T01_MANDATE_B_SYNTHETIC',
  })
  const datumA0 = new Constr(0, datumFieldsA0)
  const datumB0 = new Constr(0, datumFieldsB0)

  const nowMs = latestBlock.time * 1_000
  const setupUnsigned = await lucid
    .newTx()
    .collectFrom(seedUtxos)
    .mintAssets({
      [policyA.unit]: 1n,
      [policyB.unit]: 1n,
    }, Data.void())
    .attach.MintingPolicy(policyA.policy)
    .attach.MintingPolicy(policyB.policy)
    .pay.ToContract(lockAddress, { kind: 'inline', value: Data.to(datumA0) }, {
      lovelace: REQUIRED_LOCK_LOVELACE,
      [policyA.unit]: 1n,
    })
    .pay.ToContract(lockAddress, { kind: 'inline', value: Data.to(datumB0) }, {
      lovelace: REQUIRED_LOCK_LOVELACE,
      [policyB.unit]: 1n,
    })
    .validFrom(nowMs - 30_000)
    .validTo(nowMs + 300_000)
    .complete({ localUPLCEval: false })

  const setupSigned = await setupUnsigned.sign.withWallet().complete({ localUPLCEval: false })
  const setupCbor = setupSigned.toCBOR()
  const setupEvaluation = await evaluateYaciTx(setupCbor)
  const setupTxHash = await setupSigned.submit()
  await lucid.awaitTx(setupTxHash)

  let lockUtxos = await waitFor(
    () => lucid.utxosAt(lockAddress),
    (utxos: any[]) =>
      markerUtxos(utxos, policyA.unit).length === 1 &&
      markerUtxos(utxos, policyB.unit).length === 1,
    'two canonical initial IO6 Lock State outputs',
  )

  const lockA0 = expectOneMarker(lockUtxos, policyA.unit, 'Lock A')
  const lockB0 = expectOneMarker(lockUtxos, policyB.unit, 'Lock B')
  const decodedA0 = decodeLockDatum(lockA0)
  const decodedB0 = decodeLockDatum(lockB0)

  const seedARef = seedUtxos[0].txHash + '#' + seedUtxos[0].outputIndex
  const seedBRef = seedUtxos[1].txHash + '#' + seedUtxos[1].outputIndex

  if (decodedA0.lockVersion !== 0n || decodedB0.lockVersion !== 0n ||
      decodedA0.lockId !== policyA.unit || decodedB0.lockId !== policyB.unit ||
      decodedA0.lockGenesisRef !== seedARef || decodedB0.lockGenesisRef !== seedBRef ||
      lockA0.txHash !== setupTxHash || lockB0.txHash !== setupTxHash) {
    failSetup('T01_ASSERTION_FAILURE', 'Initial Lock State outputs do not match exact marker, seed, setup transaction or v0 identity')
  }

  const lockBRef = lockB0.txHash + '#' + lockB0.outputIndex
  const datumFieldsA1 = [...datumFieldsA0]
  datumFieldsA1[4] = 1n
  const datumA1 = new Constr(0, datumFieldsA1)

  async function buildAdvance(
    consumed: any,
    outputDatum: any,
    validityExtension: number,
    outputToWallet = false,
    includeLockBReference = true,
  ) {
    let builder = lucid
      .newTx()
      .collectFrom([consumed], Data.to(new Constr(0, [])))

    if (includeLockBReference) builder = builder.readFrom([lockB0])

    builder = builder.attach.SpendingValidator(lockValidator)
    if (outputToWallet) {
      builder = builder.pay.ToAddress(walletAddress, consumed.assets)
    } else {
      builder = builder.pay.ToContract(
        lockAddress,
        { kind: 'inline', value: Data.to(outputDatum) },
        consumed.assets,
      )
    }

    const unsigned = await builder
      .validFrom(nowMs - 30_000)
      .validTo(nowMs + validityExtension)
      .complete({ localUPLCEval: false })

    const signed = await unsigned.sign.withWallet().complete({ localUPLCEval: false })
    const cbor = signed.toCBOR() as string
    const evaluation = await evaluateYaciTx(cbor)
    return { signed, cbor, evaluation }
  }

  async function expectScriptReject(
    label: string,
    build: () => Promise<unknown>,
  ) {
    try {
      await build()
    } catch (error) {
      return classifyScriptRejection(error, label)
    }
    failSetup('T01_ASSERTION_FAILURE', 'Invalid T01 candidate was accepted: ' + label)
  }

  const negativeCases = []
  negativeCases.push(await expectScriptReject('unchanged-version', async () => {
    await buildAdvance(lockA0, new Constr(0, datumFieldsA0), 240_000)
  }))

  const mutatedRightFields = [...datumFieldsA1]
  mutatedRightFields[11] = bytes('T01_RIGHT_A_MUTATED')
  negativeCases.push(await expectScriptReject('mutated-right-binding', async () => {
    await buildAdvance(lockA0, new Constr(0, mutatedRightFields), 230_000)
  }))

  negativeCases.push(await expectScriptReject('marker-routed-away-from-lock-state', async () => {
    await buildAdvance(lockA0, new Constr(0, datumFieldsA1), 220_000, true)
  }))

  // Prepare two distinct, valid transactions spending the same v0 Lock A.
  // Both are evaluated while v0 is still unspent; the second is submitted only
  // after the first has been accepted by the local ledger.
  const acceptedCandidate = await buildAdvance(lockA0, datumA1, 200_000)
  const competingCandidate = await buildAdvance(lockA0, datumA1, 180_000)
  if (acceptedCandidate.cbor === competingCandidate.cbor) {
    failSetup('HARNESS_OR_SETUP_FAILURE', 'Competing transaction candidates are not byte-distinct')
  }

  const acceptedTxHash = await acceptedCandidate.signed.submit()
  await lucid.awaitTx(acceptedTxHash)

  const postTransitionUtxos = await waitFor(
    () => lucid.utxosAt(lockAddress),
    (utxos: any[]) => markerUtxos(utxos, policyA.unit).length === 1,
    'Lock A canonical successor',
  )
  const lockA1 = expectOneMarker(postTransitionUtxos, policyA.unit, 'Lock A successor')
  const decodedA1 = decodeLockDatum(lockA1)
  const normalizedA1Fields = [...datumFieldsA1]
  normalizedA1Fields[4] = 0n
  const immutableBindingsPreserved =
    Data.to(new Constr(0, normalizedA1Fields)) === Data.to(datumA0)

  if (!immutableBindingsPreserved ||
      decodedA1.lockGenesisRef !== seedARef ||
      decodedA1.lockId !== policyA.unit ||
      decodedA1.markerPolicy !== policyA.policyId ||
      decodedA1.markerName !== markerTokenNameA) {
    failSetup('T01_ASSERTION_FAILURE', 'Lock A successor altered an immutable binding or marker identity')
  }

  lockUtxos = await lucid.utxosAt(lockAddress)
  const survivingB = expectOneMarker(lockUtxos, policyB.unit, 'Lock B isolation')
  const decodedBSurviving = decodeLockDatum(survivingB)

  if (decodedA1.lockVersion !== 1n ||
      lockA1.txHash !== acceptedTxHash ||
      decodedBSurviving.lockVersion !== 0n ||
      survivingB.txHash !== lockB0.txHash ||
      survivingB.outputIndex !== lockB0.outputIndex ||
      decodedBSurviving.datumHex !== decodedB0.datumHex) {
    failSetup('T01_ASSERTION_FAILURE', 'A→A1 transition or B isolation invariant failed')
  }

  let competingOutcome: Record<string, unknown>
  try {
    const competingHash = await competingCandidate.signed.submit()
    await lucid.awaitTx(competingHash)
    competingOutcome = {
      status: 'UNEXPECTEDLY_ACCEPTED',
      failureLayer: 'T01_ASSERTION_FAILURE',
      txHash: competingHash,
    }
  } catch (error) {
    competingOutcome = classifyLedgerConflict(
      error,
      'competing-spend-after-accepted-v0',
      'LEDGER_DOUBLE_SPEND_CONFLICT',
    )
  }

  let replayOutcome: Record<string, unknown>
  try {
    const replayHash = await acceptedCandidate.signed.submit()
    await lucid.awaitTx(replayHash)
    replayOutcome = {
      status: 'UNEXPECTEDLY_ACCEPTED',
      failureLayer: 'T01_ASSERTION_FAILURE',
      txHash: replayHash,
    }
  } catch (error) {
    replayOutcome = classifyLedgerConflict(
      error,
      'replay-after-accepted-successor',
      'LEDGER_REPLAY_AFTER_ACCEPTANCE',
    )
  }

  if (competingOutcome.status !== 'REJECTED' || replayOutcome.status !== 'REJECTED') {
    failSetup('T01_ASSERTION_FAILURE', 'A competing spend or replay was not rejected by the local ledger', {
      competingOutcome,
      replayOutcome,
    })
  }

  const finalLockUtxos = await lucid.utxosAt(lockAddress)
  const finalLockA = expectOneMarker(finalLockUtxos, policyA.unit, 'Final Lock A')
  const finalLockB = expectOneMarker(finalLockUtxos, policyB.unit, 'Final Lock B')
  const finalDecodedA = decodeLockDatum(finalLockA)
  const finalDecodedB = decodeLockDatum(finalLockB)

  if (finalLockA.txHash !== lockA1.txHash ||
      finalLockA.outputIndex !== lockA1.outputIndex ||
      finalDecodedA.lockVersion !== 1n ||
      finalLockB.txHash !== lockB0.txHash ||
      finalLockB.outputIndex !== lockB0.outputIndex ||
      finalDecodedB.datumHex !== decodedB0.datumHex) {
    failSetup('T01_ASSERTION_FAILURE', 'Competing/replay attempts altered the final canonical lock states')
  }

  const finalARef = finalLockA.txHash + '#' + finalLockA.outputIndex
  const finalBRef = finalLockB.txHash + '#' + finalLockB.outputIndex

  console.log(JSON.stringify({
    status: 'IO6_T01_LOCAL_YACI_MECHANICS_COMPLETED',
    classification: 'LOCAL_YACI_LEDGER_EVIDENCE_ONLY',
    environment: 'local-yaci-devnet',
    walletPurpose: wallet.purpose,
    walletAddress: wallet.address,
    api: API,
    protocolVersion: protocol.protocolVersion,
    plutusV2CostModelLength: protocol.plutusV2CostModelLength,
    rawProtocolParameters: protocol.rawProtocolParameters,
    latestBlock: {
      slot: latestBlock.slot,
      time: latestBlock.time,
    },
    lockValidatorHash: lockScriptHash,
    lockValidatorAddress: lockAddress,
    setup: {
      txHash: setupTxHash,
      evaluation: setupEvaluation,
      seedA: seedUtxos[0].txHash + '#' + seedUtxos[0].outputIndex,
      seedB: seedUtxos[1].txHash + '#' + seedUtxos[1].outputIndex,
      lockA0: lockA0.txHash + '#' + lockA0.outputIndex,
      lockB0: lockB0.txHash + '#' + lockB0.outputIndex,
      markerA: policyA.unit,
      markerB: policyB.unit,
    },
    negativeCases,
    acceptedTransition: {
      txHash: acceptedTxHash,
      consumedLock: lockA0.txHash + '#' + lockA0.outputIndex,
      successor: finalARef,
      versionBefore: decodedA0.lockVersion.toString(),
      versionAfter: decodedA1.lockVersion.toString(),
      exactDelta: (decodedA1.lockVersion - decodedA0.lockVersion).toString(),
      immutableBindingsPreserved,
      evaluation: acceptedCandidate.evaluation,
    },
    twoLockIsolation: {
      lockBOriginal: lockBRef,
      lockBCurrent: finalBRef,
      sameOutRef: lockBRef === finalBRef,
      version: finalDecodedB.lockVersion.toString(),
      datumUnchanged: finalDecodedB.datumHex === decodedB0.datumHex,
    },
    replay: replayOutcome,
    competingTransaction: competingOutcome,
    limitations: [
      'T01 tests only one-shot marker initialization, per-lock state continuity and isolation in a synthetic local-devnet fixture.',
      'Profile, rights, mandates, asset and operation bindings are test placeholders only.',
      'This does not prove IO6 quantity partitioning, protected-right continuity, B1a, B1b, B4, public Preprod/Mainnet readiness or end-to-end autonomous liveness.',
      'The founder/owner performs no recurring authorization in this validator, but this trace is not the separate AUTONOMOUS-PROGRESS-01 qualification.',
    ],
  }, null, 2))
}

main().catch((error) => {
  const code = (error as { code?: string }).code ?? 'HARNESS_OR_SETUP_FAILURE'
  console.error(JSON.stringify({
    status: code,
    classification: code === 'T01_ASSERTION_FAILURE'
      ? 'T01_TEST_FAILURE'
      : 'HARNESS_OR_SETUP_FAILURE',
    message: error instanceof Error ? error.message : String(error),
    details: (error as { details?: unknown }).details ?? null,
  }, null, 2))
  process.exitCode = 1
})
