/**
 * Agent B — production Haskell V2 MintPolicy Registry first-match characterization.
 *
 * Executes the actual exported Plutus V2 MintPolicy and B1PrizePool scripts
 * against ephemeral local Yaci. All assets, Oracle and Registry outputs are
 * synthetic. Registry reference UTxOs are intentionally created by ordinary
 * wallet payments: the Registry validator is not executed for reference inputs.
 *
 * Expected current-source characterization:
 *  - two matching Pending Registry refs: Issue is accepted (uniqueness gap);
 *  - valid then conflicting refs: Issue is accepted (second ref is ignored);
 *  - conflicting then valid refs: Issue is rejected (first ref wins).
 *
 * This is a security finding, not an authorization or a validator fix.
 */
import {
  Blockfrost,
  Constr,
  Data,
  Lucid,
  getAddressDetails,
  mintingPolicyToId,
  scriptFromNative,
  validatorToAddress,
  validatorToScriptHash,
  type Script,
  type UTxO,
} from '@lucid-evolution/lucid'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { buildScriptsFromLucid, counterValidator } from '../../src/loadValidator'
import { defaultPrizeTable } from '../../src/gameRules'
import { bindPublishedReferenceScript, type RevealReferencePurpose } from './revealReferenceScripts'
import { encodeTicketSerial } from '../../src/ticketIdentity'
import {
  encodeBeaconTarget,
  playerCommitment,
  ticketCommitment,
  toHex,
  type BeaconTarget,
} from '../../src/beacon'

const API = 'http://127.0.0.1:8080/api/v1'
const WALLET_PATH = '/tmp/immortal-yaci-test-wallet.json'
const OUT = 'audit/yaci-evidence'
const PRICE_USDM = 100n
const POOL_LIQUIDITY_USDM = 400_000n
const POOL_LOVELACE = 10_000_000n
const COUNTER_LOVELACE = 2_000_000n
const ORACLE_LOVELACE = 3_000_000n
const REGISTRY_LOVELACE = 3_000_000n
const PRIZE_LOVELACE = 3_000_000n
const BUYER_TICKET_LOVELACE = 2_000_000n
const TREASURY_LOVELACE = 2_600_000n
const POOL_TOKEN_NAME_HEX = '504f4f4c'
const ORACLE_TOKEN_NAME_HEX = '4f5241434c45'
const GAME_VERSION = new TextEncoder().encode('V1')
const FIXED_PLAYER_SECRET = new Uint8Array(32).fill(0x11)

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
type RegistryCaseInput = { brRound: bigint; targetRound: bigint; relayerPkh: string }
type RegistryPair = { label: string; txHash: string; txCbor: string; utxos: UTxO[] }

const jsonReplacer = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? value.toString() : value

function ref(utxo: UTxO): string {
  return utxo.txHash + '#' + utxo.outputIndex
}
function asHex(bytes: Uint8Array): string {
  return toHex(bytes)
}
function poolDatum(prizeHash: string, reserve: bigint, count: bigint): Constr {
  return new Constr(0, [
    POOL_LIQUIDITY_USDM, 0n, reserve, count, 0n, 10_000n, 0n, prizeHash,
  ])
}
function registryDatum(target: BeaconTarget, fields: RegistryCaseInput): Constr {
  return new Constr(0, [
    fields.brRound,
    new Constr(0, [
      BigInt(target.networkId),
      BigInt(target.round),
      asHex(target.mainchainRef),
      asHex(target.version),
    ]),
    new Constr(0, []),
    '',
    '',
    '',
    fields.relayerPkh,
  ])
}
function decodeRegistryRound(utxo: UTxO): bigint {
  if (!utxo.datum) throw new Error('Registry fixture lost its inline datum: ' + ref(utxo))
  const decoded = Data.from(utxo.datum) as unknown as { index?: number; fields?: unknown[] }
  if (decoded.index !== 0 || !Array.isArray(decoded.fields) || decoded.fields.length !== 7) {
    throw new Error('Registry fixture datum is not the canonical seven-field constructor')
  }
  return BigInt(String(decoded.fields[0]))
}
function makePrizeDatum(
  ticketPolicyId: string,
  ticketNameHex: string,
  poolHash: string,
  target: BeaconTarget,
  serial: number,
  issuedAt: bigint,
  commitmentHex: string,
  playerCommitmentHex: string,
): Constr {
  return new Constr(0, [
    ticketPolicyId,
    ticketNameHex,
    playerCommitmentHex,
    PRICE_USDM,
    commitmentHex,
    asHex(GAME_VERSION),
    BigInt(serial),
    0n,
    '',
    '',
    new Constr(0, []),
    '',
    0n,
    new Constr(0, [
      BigInt(target.networkId),
      BigInt(target.round),
      asHex(target.mainchainRef),
      asHex(target.version),
    ]),
    new Constr(0, []),
    '',
    '',
    '',
    poolHash,
    issuedAt,
    issuedAt + 86_400_000n,
    0n,
    0n,
  ])
}
async function waitFor<T>(
  fn: () => Promise<T>,
  predicate: (value: T) => boolean,
  label: string,
): Promise<T> {
  for (let i = 0; i < 90; i += 1) {
    const value = await fn()
    if (predicate(value)) return value
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
  throw new Error('Timed out waiting for ' + label)
}

async function publishReferenceScript(
  lucid: any,
  address: string,
  label: string,
  script: Script,
  expectedHash: string,
  hashKind: 'policy' | 'validator',
): Promise<{ label: string; txHash: string; txCbor: string; txBytes: number; utxo: UTxO; scriptHash: string }> {
  const tx = await lucid.newTx()
    .pay.ToAddressWithData(address, undefined, { lovelace: 10_000_000n }, script)
    .complete({ localUPLCEval: false })
  const signed = await tx.sign.withWallet().complete({ localUPLCEval: false })
  const txCbor = signed.toCBOR()
  const txBytes = Buffer.from(txCbor.replace(/^0x/, ''), 'hex').length
  if (txBytes > 16_384) {
    throw new Error(label + ' reference-script publication exceeds Cardano maxTxSize: ' + txBytes)
  }
  const txHash = await signed.submit()
  await lucid.awaitTx(txHash)
  const outputs = await waitFor(
    () => lucid.utxosAt(address),
    (utxos) => utxos.some((u) => u.txHash.toLowerCase() === txHash.toLowerCase() && u.address === address),
    label + ' reference-script publishing output',
  )
  const candidates = outputs.filter(
    (u) => u.txHash.toLowerCase() === txHash.toLowerCase() && u.address === address,
  )
  let utxo: UTxO | undefined
  const bindingErrors: string[] = []
  for (const candidate of candidates) {
    try {
      utxo = bindPublishedReferenceScript({
        purpose: label as RevealReferencePurpose,
        publishedTxCbor: txCbor,
        expectedScript: script,
        referenceAddress: address,
        utxo: candidate,
      })
      break
    } catch (error) {
      bindingErrors.push(error instanceof Error ? error.message : String(error))
    }
  }
  if (!utxo?.scriptRef) {
    throw new Error(
      label + ' reference-script output could not be bound to the exact publishing CBOR: ' +
      bindingErrors.join(' | '),
    )
  }
  const scriptHash = hashKind === 'policy'
    ? mintingPolicyToId(utxo.scriptRef as Script)
    : validatorToScriptHash(utxo.scriptRef as Script)
  if (scriptHash.toLowerCase() !== expectedHash.toLowerCase()) {
    throw new Error(label + ' reference-script hash mismatch: ' + scriptHash + ' != ' + expectedHash)
  }
  return { label, txHash, txCbor, txBytes, utxo, scriptHash }
}
async function evaluateYaciTx(txCbor: string): Promise<EvaluationRedeemer[]> {
  const cbor = txCbor.startsWith('0x') ? txCbor.slice(2) : txCbor
  if (!/^[0-9a-fA-F]+$/.test(cbor) || cbor.length % 2 !== 0) {
    throw new Error('Yaci evaluator received malformed transaction CBOR')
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
    throw new Error('Yaci evaluation failed (HTTP ' + response.status + '): ' + raw.slice(0, 3000))
  }
  return Object.entries(parsed.result.EvaluationResult).map(([pointer, units]) => {
    const [redeemer_tag, redeemer_index] = pointer.split(':')
    const margin = (value: number) => Math.ceil(value * 1.01)
    return {
      redeemer_tag,
      redeemer_index: Number(redeemer_index),
      ex_units: { mem: margin(Number(units.memory)), steps: margin(Number(units.steps)) },
    }
  })
}
function githubOutput(name: string, value: string): void {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, name + '=' + value + '\n')
}

async function main(): Promise<void> {
  const wallet = JSON.parse(readFileSync(WALLET_PATH, 'utf8')) as {
    purpose: string; address: string; seed: string
  }
  if (wallet.purpose !== 'ephemeral-local-devnet-only') {
    throw new Error('Refusing wallet without the explicit local-devnet-only purpose marker')
  }
  const latest = await (await fetch(API + '/blocks/latest')).json() as { slot: number; time: number }
  if (!Number.isSafeInteger(latest.slot) || !Number.isSafeInteger(latest.time) || latest.time <= 0) {
    throw new Error('Yaci latest block has no usable slot/time anchor')
  }
  const zeroTime = latest.time * 1000
  const lucidProvider = new Blockfrost(API, '') as Blockfrost & {
    evaluateTx: (tx: string, additionalUTxOs?: unknown[]) => Promise<EvaluationRedeemer[]>
  }
  const lucid = await Lucid(lucidProvider, 'Preprod', {
    slotConfig: { zeroTime, zeroSlot: latest.slot, slotLength: 1000 },
  })
  lucid.selectWallet.fromSeed(wallet.seed)
  const address = await lucid.wallet().address()
  if (address !== wallet.address) throw new Error('Local test wallet address differs from its manifest')
  const keyHash = getAddressDetails(address).paymentCredential?.hash
  if (!keyHash || keyHash.length !== 56) throw new Error('Cannot derive local test wallet payment key hash')

  const testPolicy = scriptFromNative({
    type: 'all',
    scripts: [{ type: 'sig', keyHash }],
  } as any)
  const testPolicyId = mintingPolicyToId(testPolicy)
  const poolUnit = testPolicyId + POOL_TOKEN_NAME_HEX
  const oracleUnit = testPolicyId + ORACLE_TOKEN_NAME_HEX
  const scripts = buildScriptsFromLucid(
    {
      ...lucid,
      utils: {
        validatorToScriptHash,
        mintingPolicyToId,
        validatorToAddress: (script: Script) => validatorToAddress('Preprod', script),
      },
    } as any,
    defaultPrizeTable,
    keyHash,
    testPolicyId,
    ORACLE_TOKEN_NAME_HEX,
    testPolicyId,
    POOL_TOKEN_NAME_HEX,
  )
  if (!scripts.counterAddress || !scripts.registryAddress || !scripts.prizeAddress ||
      !scripts.treasuryAddress || !scripts.b1PrizePoolAddress || !scripts.b1PrizePoolHash) {
    throw new Error('Unable to derive the canonical Haskell V2 script topology')
  }
  const ticketPolicyId = scripts.ticketPolicyId

  // Keep the Issue transaction under Cardano's 16 KiB ceiling by resolving
  // the production Haskell V2 scripts through reference-script UTxOs.
  // Publish one script per transaction so each publication remains bounded.
  const mintPolicyReference = await publishReferenceScript(
    lucid,
    address,
    'MintPolicy',
    scripts.mintPolicy,
    ticketPolicyId,
    'policy',
  )
  const counterReference = await publishReferenceScript(
    lucid,
    address,
    'CounterValidator',
    counterValidator,
    scripts.counterHash,
    'validator',
  )
  const poolReference = await publishReferenceScript(
    lucid,
    address,
    'B1PrizePool',
    scripts.b1PrizePool,
    scripts.b1PrizePoolHash,
    'validator',
  )
  const referenceScriptPublications = [
    mintPolicyReference,
    counterReference,
    poolReference,
  ]

  const nativeUnits = { [poolUnit]: 1n, [oracleUnit]: 1n }
  const now = BigInt(zeroTime)
  const oracleDatum = new Constr(0, ['', '', 100n, now, keyHash])

  // One wallet-only bootstrap mints the Oracle and Pool test identity units,
  // creates the actual Counter and B1PrizePool script UTxOs, and creates the
  // Oracle reference UTxO. No BeaconRegistry validator is invoked here.
  const bootstrap = await lucid.newTx()
    .mintAssets(nativeUnits, Data.void())
    .attach.MintingPolicy(testPolicy)
    .pay.ToContract(scripts.counterAddress, { kind: 'inline', value: Data.to(0n) }, {
      lovelace: COUNTER_LOVELACE,
    })
    .pay.ToContract(scripts.b1PrizePoolAddress, {
      kind: 'inline',
      value: Data.to(poolDatum(scripts.prizeHash, 0n, 0n)),
    }, {
      lovelace: POOL_LOVELACE,
      [poolUnit]: 1n,
    })
    .pay.ToContract(scripts.treasuryAddress, { kind: 'inline', value: Data.to(oracleDatum) }, {
      lovelace: ORACLE_LOVELACE,
      [oracleUnit]: 1n,
    })
    .addSigner(address)
    .complete({ localUPLCEval: false })
  const bootstrapSigned = await bootstrap.sign.withWallet().complete({ localUPLCEval: false })
  const bootstrapCbor = bootstrapSigned.toCBOR()
  const bootstrapHash = await bootstrapSigned.submit()
  await lucid.awaitTx(bootstrapHash)

  let counterUtxos = await lucid.utxosAt(scripts.counterAddress)
  let poolUtxos = await lucid.utxosAt(scripts.b1PrizePoolAddress)
  let oracleUtxos = await lucid.utxosAt(scripts.treasuryAddress)
  let counterUtxo = counterUtxos.find((u) => u.txHash === bootstrapHash)
  let poolUtxo = poolUtxos.find((u) => u.txHash === bootstrapHash && u.assets[poolUnit] === 1n)
  const oracleUtxo = oracleUtxos.find((u) => u.txHash === bootstrapHash && u.assets[oracleUnit] === 1n)
  if (!counterUtxo || !poolUtxo || !oracleUtxo) {
    throw new Error('Bootstrap did not produce the expected Counter, Pool and Oracle UTxOs')
  }
  const initialCounterOutRef = ref(counterUtxo)
  const initialPoolOutRef = ref(poolUtxo)

  const target: BeaconTarget = {
    networkId: 0,
    round: 42,
    mainchainRef: new TextEncoder().encode('MINT-POLICY-FIRST-MATCH-ROUND-42'),
    version: GAME_VERSION,
  }
  const registryConfigs = {
    valid: { brRound: 42n, targetRound: 42n, relayerPkh: keyHash },
    conflict: { brRound: 41n, targetRound: 42n, relayerPkh: keyHash },
  }
  const registryAddress = scripts.registryAddress
  const pairs = new Map<string, RegistryPair>()
  async function createPair(label: string, entries: RegistryCaseInput[]): Promise<RegistryPair> {
    if (entries.length !== 2) throw new Error('Each Registry pair must have exactly two outputs')
    const tx = await lucid.newTx()
      .pay.ToContract(registryAddress, { kind: 'inline', value: Data.to(registryDatum(target, entries[0])) }, {
        lovelace: REGISTRY_LOVELACE,
      })
      .pay.ToContract(registryAddress, { kind: 'inline', value: Data.to(registryDatum(target, entries[1])) }, {
        lovelace: REGISTRY_LOVELACE,
      })
      .complete({ localUPLCEval: false })
    const signed = await tx.sign.withWallet().complete({ localUPLCEval: false })
    const txCbor = signed.toCBOR()
    const txHash = await signed.submit()
    await lucid.awaitTx(txHash)
    const found = await waitFor(
      () => lucid.utxosAt(registryAddress),
      (utxos) => utxos.filter((u) => u.txHash === txHash).length === 2,
      label + ' Registry reference outputs',
    )
    const utxos = found.filter((u) => u.txHash === txHash).sort((a, b) => a.outputIndex - b.outputIndex)
    if (utxos.length !== 2 ||
        decodeRegistryRound(utxos[0]) !== entries[0].brRound ||
        decodeRegistryRound(utxos[1]) !== entries[1].brRound) {
      throw new Error(label + ' Registry output order does not match the requested TxOutRef order')
    }
    const pair = { label, txHash, txCbor, utxos }
    pairs.set(label, pair)
    return pair
  }
  const duplicatePair = await createPair('duplicate-valid', [registryConfigs.valid, registryConfigs.valid])
  const validThenConflictPair = await createPair('valid-then-conflict', [registryConfigs.valid, registryConfigs.conflict])
  const conflictThenValidPair = await createPair('conflict-then-valid', [registryConfigs.conflict, registryConfigs.valid])

  let lastValidBudgets: EvaluationRedeemer[] | null = null
  let expectedNegativeBuild = false
  let negativeBudgetFallbackUsed = false
  let negativeEvaluationError = ''
  lucidProvider.evaluateTx = async (txCbor: string, _additionalUTxOs = []) => {
    try {
      const measured = await evaluateYaciTx(txCbor)
      if (measured.length === 0) throw new Error('Yaci returned an empty EvaluationResult')
      lastValidBudgets = measured
      return measured
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (!expectedNegativeBuild || !lastValidBudgets ||
          !/EvaluationFailure|scripts? failed to evaluate|validationError|Plutus.*failed/i.test(message)) {
        throw error
      }
      negativeBudgetFallbackUsed = true
      negativeEvaluationError = error instanceof Error ? error.message : String(error)
      console.log(JSON.stringify({
        event: 'MINT_POLICY_EXPECTED_NEGATIVE_REUSED_LAST_VALID_BUDGET',
        budgets: lastValidBudgets,
        evaluationError: error instanceof Error ? error.message.slice(0, 1200) : String(error),
      }))
      return lastValidBudgets
    }
  }

  let serial = 0
  const acceptedCases: Array<Record<string, unknown>> = []
  async function submitAcceptedCase(label: string, pair: RegistryPair): Promise<void> {
    const identity = encodeTicketSerial(serial)
    const ticketUnit = ticketPolicyId + identity.tokenNameHex
    const targetEncoding = encodeBeaconTarget(target)
    const playerCommit = await playerCommitment(target.round, serial, FIXED_PLAYER_SECRET)
    const commitment = await ticketCommitment(
      new TextEncoder().encode(identity.tokenNameAscii),
      playerCommit,
      GAME_VERSION,
      serial,
      Number(PRICE_USDM),
      targetEncoding,
    )
    const prizeDatum = makePrizeDatum(
      ticketPolicyId,
      identity.tokenNameHex,
      scripts.b1PrizePoolHash,
      target,
      serial,
      now,
      toHex(commitment),
      toHex(playerCommit),
    )
    const nextPoolDatum = poolDatum(
      scripts.prizeHash,
      BigInt(serial + 1) * PRICE_USDM,
      BigInt(serial + 1),
    )
    const tx = await lucid.newTx()
      .validFrom(Number(now - 1000n))
      .validTo(Number(now + 60_000n))
      .readFrom([
        mintPolicyReference.utxo,
        counterReference.utxo,
        poolReference.utxo,
        ...pair.utxos,
        oracleUtxo!,
      ])
      .collectFrom([counterUtxo!], Data.void())
      .mintAssets({ [ticketUnit]: 1n }, Data.void())
      .collectFrom([poolUtxo!], Data.to(new Constr(1, [PRICE_USDM])))
      .pay.ToContract(scripts.counterAddress!, { kind: 'inline', value: Data.to(BigInt(serial + 1)) }, {
        lovelace: counterUtxo!.assets.lovelace ?? COUNTER_LOVELACE,
      })
      .pay.ToContract(scripts.prizeAddress!, { kind: 'inline', value: Data.to(prizeDatum) }, {
        lovelace: PRIZE_LOVELACE,
      })
      .pay.ToContract(scripts.b1PrizePoolAddress!, { kind: 'inline', value: Data.to(nextPoolDatum) }, poolUtxo!.assets)
      .pay.ToContract(scripts.treasuryAddress!, { kind: 'inline', value: Data.to(new Constr(0, [])) }, {
        lovelace: TREASURY_LOVELACE,
      })
      .pay.ToAddress(address, { lovelace: BUYER_TICKET_LOVELACE, [ticketUnit]: 1n })
      .addSigner(address)
      .complete({ localUPLCEval: false })
    const signed = await tx.sign.withWallet().complete({ localUPLCEval: false })
    const txCbor = signed.toCBOR()
    if (Buffer.from(txCbor.replace(/^0x/, ''), 'hex').length > 16_384) {
      throw new Error(label + ' transaction exceeds the Cardano transaction-size limit')
    }
    const txHash = await signed.submit()
    await lucid.awaitTx(txHash)
    const [nextCounters, nextPools, buyerOutputs] = await Promise.all([
      waitFor(() => lucid.utxosAt(scripts.counterAddress!), (xs) => xs.some((u) => u.txHash === txHash), label + ' Counter continuation'),
      waitFor(() => lucid.utxosAt(scripts.b1PrizePoolAddress!), (xs) => xs.some((u) => u.txHash === txHash && u.assets[poolUnit] === 1n), label + ' Pool continuation'),
      waitFor(() => lucid.utxosAt(address), (xs) => xs.some((u) => u.txHash === txHash && (u.assets[ticketUnit] ?? 0n) === 1n), label + ' ticket NFT'),
    ])
    const nextCounter = nextCounters.find((u) => u.txHash === txHash)
    const nextPool = nextPools.find((u) => u.txHash === txHash && u.assets[poolUnit] === 1n)
    const ticketOut = buyerOutputs.find((u) => u.txHash === txHash && (u.assets[ticketUnit] ?? 0n) === 1n)
    if (!nextCounter || !nextPool || !ticketOut) throw new Error(label + ' accepted but expected outputs were not observed')
    const record = {
      label,
      serial,
      txHash,
      txCbor,
      txBytes: Buffer.from(txCbor.replace(/^0x/, ''), 'hex').length,
      registryReferences: pair.utxos.map((u) => ref(u)),
      referenceOutputOrder: pair.utxos.map((u) => u.outputIndex),
      accepted: true,
      ticketUnit,
      counterOutRef: ref(nextCounter),
      poolOutRef: ref(nextPool),
      ticketOutRef: ref(ticketOut),
    }
    acceptedCases.push(record)
    counterUtxo = nextCounter
    poolUtxo = nextPool
    serial += 1
  }

  await submitAcceptedCase('two-matching-registry-references', duplicatePair)
  await submitAcceptedCase('valid-registry-then-conflicting-registry', validThenConflictPair)

  const serialBeforeNegative = serial
  const identity = encodeTicketSerial(serialBeforeNegative)
  const ticketUnit = ticketPolicyId + identity.tokenNameHex
  const playerCommit = await playerCommitment(target.round, serialBeforeNegative, FIXED_PLAYER_SECRET)
  const commitment = await ticketCommitment(
    new TextEncoder().encode(identity.tokenNameAscii),
    playerCommit,
    GAME_VERSION,
    serialBeforeNegative,
    Number(PRICE_USDM),
    encodeBeaconTarget(target),
  )
  const negativePrizeDatum = makePrizeDatum(
    ticketPolicyId,
    identity.tokenNameHex,
    scripts.b1PrizePoolHash,
    target,
    serialBeforeNegative,
    now,
    toHex(commitment),
    toHex(playerCommit),
  )
  const negativePoolDatum = poolDatum(
    scripts.prizeHash,
    BigInt(serialBeforeNegative + 1) * PRICE_USDM,
    BigInt(serialBeforeNegative + 1),
  )
  expectedNegativeBuild = true
  const negativeTx = await lucid.newTx()
    .validFrom(Number(now - 1000n))
    .validTo(Number(now + 60_000n))
    .readFrom([
      mintPolicyReference.utxo,
      counterReference.utxo,
      poolReference.utxo,
      ...conflictThenValidPair.utxos,
      oracleUtxo!,
    ])
    .collectFrom([counterUtxo!], Data.void())
    .mintAssets({ [ticketUnit]: 1n }, Data.void())
    .collectFrom([poolUtxo!], Data.to(new Constr(1, [PRICE_USDM])))
    .pay.ToContract(scripts.counterAddress!, { kind: 'inline', value: Data.to(BigInt(serialBeforeNegative + 1)) }, {
      lovelace: counterUtxo!.assets.lovelace ?? COUNTER_LOVELACE,
    })
    .pay.ToContract(scripts.prizeAddress!, { kind: 'inline', value: Data.to(negativePrizeDatum) }, {
      lovelace: PRIZE_LOVELACE,
    })
    .pay.ToContract(scripts.b1PrizePoolAddress!, { kind: 'inline', value: Data.to(negativePoolDatum) }, poolUtxo!.assets)
    .pay.ToContract(scripts.treasuryAddress!, { kind: 'inline', value: Data.to(new Constr(0, [])) }, {
      lovelace: TREASURY_LOVELACE,
    })
    .pay.ToAddress(address, { lovelace: BUYER_TICKET_LOVELACE, [ticketUnit]: 1n })
    .addSigner(address)
    .complete({ localUPLCEval: false })
    .catch((error: unknown) => {
      expectedNegativeBuild = false
      throw error
    })
  const negativeSigned = await negativeTx.sign.withWallet().complete({ localUPLCEval: false })
  expectedNegativeBuild = false
  const negativeCbor = negativeSigned.toCBOR()
  if (Buffer.from(negativeCbor.replace(/^0x/, ''), 'hex').length > 16_384) {
    throw new Error('Conflicting-first negative transaction exceeds the Cardano transaction-size limit')
  }
  const prizeOutputsBeforeNegative = await lucid.utxosAt(scripts.prizeAddress!)
  const treasuryOutputsBeforeNegative = await lucid.utxosAt(scripts.treasuryAddress!)
  let negativeSubmitError = ''
  let negativeTxHash: string | null = null
  let negativeRejectedAtSubmit = false
  try {
    negativeTxHash = await negativeSigned.submit()
    await lucid.awaitTx(negativeTxHash)
  } catch (error) {
    negativeRejectedAtSubmit = negativeTxHash === null
    negativeSubmitError = error instanceof Error ? error.message : String(error)
  }
  if (!negativeRejectedAtSubmit) {
    throw new Error('Conflicting-first transaction was not rejected by ledger submission: ' + negativeSubmitError)
  }

  const [counterAfterNegative, poolAfterNegative, walletAfterNegative, prizeAfterNegative, treasuryAfterNegative] = await Promise.all([
    lucid.utxosAt(scripts.counterAddress!),
    lucid.utxosAt(scripts.b1PrizePoolAddress!),
    lucid.utxosAt(address),
    lucid.utxosAt(scripts.prizeAddress!),
    lucid.utxosAt(scripts.treasuryAddress!),
  ])
  const counterPreserved = counterAfterNegative.some((u) => ref(u) === ref(counterUtxo!))
  const poolPreserved = poolAfterNegative.some((u) => ref(u) === ref(poolUtxo!))
  const ticketNotMinted = !walletAfterNegative.some((u) => (u.assets[ticketUnit] ?? 0n) === 1n)
  const prizeOutputsUnchanged = prizeAfterNegative.length === prizeOutputsBeforeNegative.length
  const treasuryOutputsUnchanged = treasuryAfterNegative.length === treasuryOutputsBeforeNegative.length
  if (!counterPreserved || !poolPreserved || !ticketNotMinted ||
      !prizeOutputsUnchanged || !treasuryOutputsUnchanged) {
    throw new Error('Rejected Issue changed Counter/Pool/Prize/Treasury state or created the ticket NFT')
  }

  const evidence = {
    evidenceId: 'MINT_POLICY_REGISTRY_FIRST_MATCH_YACI_V1',
    classification: 'LOCAL_YACI_LEDGER_CHARACTERIZATION_ONLY',
    environment: 'ephemeral-local-yaci-devnet',
    branchSha: process.env.GITHUB_SHA ?? null,
    walletPurpose: wallet.purpose,
    walletAddress: address,
    referenceScripts: referenceScriptPublications.map((entry) => ({
      label: entry.label,
      txHash: entry.txHash,
      txCbor: entry.txCbor,
      txBytes: entry.txBytes,
      outRef: ref(entry.utxo),
      scriptHash: entry.scriptHash,
      scriptVersion: entry.utxo.scriptRef?.type ?? null,
    })),
    scriptIdentity: {
      mintPolicyId: ticketPolicyId,
      counterHash: scripts.counterHash,
      prizeHash: scripts.prizeHash,
      registryHash: scripts.registryHash,
      treasuryHash: scripts.treasuryHash,
      b1PrizePoolHash: scripts.b1PrizePoolHash,
      testAuthorityPolicyId: testPolicyId,
      poolUnit,
      oracleUnit,
    },
    bootstrap: {
      txHash: bootstrapHash,
      txCbor: bootstrapCbor,
      initialCounterOutRef,
      initialPoolOutRef,
      oracleOutRef: ref(oracleUtxo),
      oracleDatum: 'legacy OracleDatum(ADA, price=100, timestamp=local Yaci anchor, publisher=ephemeral wallet)',
      initialPoolLiquiditySubunits: POOL_LIQUIDITY_USDM.toString(),
    },
    target: {
      networkId: target.networkId,
      round: target.round,
      mainchainRefHex: asHex(target.mainchainRef),
      versionHex: asHex(target.version),
    },
    registryPairs: Array.from(pairs.values()).map((p) => ({
      label: p.label,
      bootstrapTxHash: p.txHash,
      bootstrapTxCbor: p.txCbor,
      orderedReferences: p.utxos.map((u, index) => ({
        index,
        outRef: ref(u),
        outputIndex: u.outputIndex,
        valueLovelace: (u.assets.lovelace ?? 0n).toString(),
      })),
    })),
    acceptedCases,
    conflictThenValid: {
      references: conflictThenValidPair.utxos.map((u) => ref(u)),
      txCbor: negativeCbor,
      rejectedAtSubmit: negativeRejectedAtSubmit,
      transactionHash: negativeTxHash,
      error: negativeSubmitError,
      usedPreviousValidExUnits: negativeBudgetFallbackUsed,
      negativeEvaluationError,
      counterPreserved,
      poolPreserved,
      ticketNotMinted,
      prizeOutputsUnchanged,
      treasuryOutputsUnchanged,
    },
    observedProperties: {
      multipleMatchingReferencesAccepted: acceptedCases[0]?.accepted === true,
      validThenConflictingAccepted: acceptedCases[1]?.accepted === true,
      conflictingThenValidRejected: negativeRejectedAtSubmit,
      referenceOrderChangesDecision: acceptedCases[1]?.accepted === true && negativeRejectedAtSubmit,
    },
    limitations: [
      'The test executes the checked-in Haskell V2 MintPolicy and B1PrizePool on ephemeral local Yaci with synthetic test assets and an ephemeral test wallet.',
      'Registry outputs are ordinary wallet-created Pending fixtures and are reference inputs only; no Registry validator invocation authenticates their provenance.',
      'This does not establish G1 governance snapshot/configuration authenticity or G2 deterministic Materios target proof.',
      'This is not Preprod/mainnet qualification, production readiness, or permission to modify the validators or deployment.',
    ],
  }
  mkdirSync(OUT, { recursive: true })
  writeFileSync(OUT + '/mint-policy-registry-first-match-ledger-characterization.json', JSON.stringify(evidence, jsonReplacer, 2) + '\n')
  writeFileSync(OUT + '/mint-policy-registry-duplicate.cbor', Buffer.from(String(acceptedCases[0].txCbor).replace(/^0x/, ''), 'hex'))
  writeFileSync(OUT + '/mint-policy-registry-valid-then-conflict.cbor', Buffer.from(String(acceptedCases[1].txCbor).replace(/^0x/, ''), 'hex'))
  writeFileSync(OUT + '/mint-policy-registry-conflict-then-valid.cbor', Buffer.from(negativeCbor.replace(/^0x/, ''), 'hex'))

  const ambiguityAccepted = acceptedCases[0]?.accepted === true
  const orderDependent = acceptedCases[1]?.accepted === true && negativeRejectedAtSubmit
  githubOutput('registry_reference_ambiguity_accepted', String(ambiguityAccepted))
  githubOutput('registry_reference_order_dependence_accepted', String(orderDependent))
  console.log(JSON.stringify({
    mintPolicyRegistryYaci: 'CHARACTERIZATION_COMPLETED',
    acceptedCases: acceptedCases.map((x) => ({ label: x.label, txHash: x.txHash, refs: x.registryReferences })),
    conflictThenValid: {
      rejectedAtSubmit: negativeRejectedAtSubmit,
      error: negativeSubmitError,
      counterPreserved,
      poolPreserved,
      ticketNotMinted,
    },
    securityFinding: ambiguityAccepted && orderDependent
      ? 'MINT_POLICY_ACCEPTS_AMBIGUOUS_REGISTRY_AND_FIRST_MATCH_ORDER_CHANGES_ISSUE_RESULT'
      : 'EXPECTED_SECURITY_FINDING_NOT_REPRODUCED',
    evidence: OUT + '/mint-policy-registry-first-match-ledger-characterization.json',
  }, null, 2))
}
main().catch((error) => {
  console.error('[MintPolicy Registry first-match Yaci characterization]', error)
  process.exitCode = 1
})
