/**
 * PRE-RICH prize flow:
 *
 *   Mint → Pending / BeaconPending
 *     → SyncBeacon → Pending / BeaconReady
 *     → Reveal → Revealed (payout frozen, reserve released, liability created)
 *     → Claim → Claimed (NFT kept, no mandatory burn, liability reduced)
 *
 * PrizeStatus: Pending=0, Revealed=1, Claimed=2
 * PrizeDatum fields 0..22 (18 prizePoolHash, 19 issuedAt, 20 expiresAt, 21 row1Tier, 22 row2Tier)
 *
 * B1: reveal/claim transactions coordinate PrizeValidator + B1PrizePool.
 */

import { Constr, Data, type Script, type UTxO } from 'lucid-cardano'

import wallet from './wallet'

import { buildScriptsFromLucid } from './loadValidator'

import {
  B1_PRIZE_POOL_REFERENCE_ADDRESS,
  ORACLE_PUBLISHER_PKH,
  TUSDM_POLICY_ID,
  TUSDM_TOKEN_NAME_HEX,
  PRIZE_VALIDATOR_REFERENCE_ADDRESS,
} from './config'

import {
  deriveBeacon,
  deriveTicketSeed,
  deriveSymbolsSeed,
  field,
  fromHex,
  playerCommitment,
  sha256,
  toHex,
} from './beacon'

import {
  classifyRowTier,
  defaultPrizeTable,
  generateSymbols,
  rowPayoutTotal,
  type PrizeTable,
} from './gameRules'

import { signAndSubmitTx, signAndSubmitEconomicTx } from './txHelpers'
import type { EconomicAdmissionWitness } from '../Adapter/CARDANO/runtime/EconomicAdmission'
import { assertObservedTicketNft, certifyTicketBinding, type CertifiedTicketState } from '../PRE-RICH/src/PreRichCertifiedTicket'
import { deriveExpiryAccounting } from '../PRE-RICH/src/PreRichExpireAccounting'

import {
  assertSettlementQuoteMatchesPrize,
  type CertifiedSettlementQuote,
} from '../PRE-RICH/src/PreRichCertifiedSettlement'

// ---------------------------------------------------------------------------
// Plutus Data helpers
// ---------------------------------------------------------------------------

type AnyData = Data

function constr(index: number, fields: AnyData[] = []): Data {
  return new Constr<Data>(index, fields) as unknown as Data
}

function bytesData(hex: string): Data {
  return hex.toLowerCase()
}

function emptyConstr(index: number): Data {
  return constr(index, [])
}

// ---------------------------------------------------------------------------
// Generic datum decoding helpers
// ---------------------------------------------------------------------------

type DataFields = {
  fields: unknown[]
}

function asFields(value: unknown): unknown[] | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<DataFields>
  return Array.isArray(candidate.fields) ? candidate.fields : null
}

function parseData(raw: unknown): unknown {
  if (raw == null) return null
  if (typeof raw === 'string') {
    try {
      return Data.from(raw)
    } catch {
      return null
    }
  }
  if (
    typeof raw === 'object' &&
    Array.isArray((raw as { fields?: unknown }).fields)
  ) {
    return raw
  }
  return raw
}

function constrIndex(value: unknown): number | null {
  if (!value || typeof value !== 'object') return null
  const v = value as { index?: unknown; constr?: unknown }
  if (v.index !== undefined) {
    const index = Number(v.index)
    return Number.isInteger(index) ? index : null
  }
  if (v.constr !== undefined) {
    const index = Number(v.constr)
    return Number.isInteger(index) ? index : null
  }
  return null
}

function bytesField(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (
    value &&
    typeof value === 'object' &&
    typeof (value as { bytes?: unknown }).bytes === 'string'
  ) {
    return (value as { bytes: string }).bytes
  }
  return null
}

function integerField(value: unknown): number | null {
  if (typeof value === 'number') return value
  if (typeof value === 'bigint') return Number(value)
  if (value && typeof value === 'object' && 'int' in value) {
    return Number((value as { int: number | bigint | string }).int)
  }
  return null
}

// ---------------------------------------------------------------------------
// UTxO value
// ---------------------------------------------------------------------------

function utxoAssets(utxo: UTxO): Record<string, bigint> {
  if (utxo.assets) return utxo.assets
  const legacy = (utxo as unknown as { value?: Record<string, bigint> }).value
  if (legacy) return legacy
  throw new Error('UTxO without assets')
}

// ---------------------------------------------------------------------------
// B1PrizePool datum helpers
// ---------------------------------------------------------------------------

type B1PrizePoolState = { fields: unknown[] }

function decodeB1PrizePoolDatum(utxo: UTxO): B1PrizePoolState | null {
  try {
    const raw = utxo.datum
    if (raw == null) return null
    const parsed = parseData(raw)
    const fields = asFields(parsed)
    if (!fields || fields.length !== 8) return null
    return { fields }
  } catch {
    return null
  }
}

function b1ppField(state: B1PrizePoolState, index: number): unknown {
  return state.fields[index]
}

function b1ppInt(state: B1PrizePoolState, index: number): number | null {
  return integerField(b1ppField(state, index))
}

// ---------------------------------------------------------------------------
// Redeemers
// ---------------------------------------------------------------------------

/** SyncBeacon=0, Reveal=1 [secret], Claim=2 */
function syncBeaconRedeemer(): Data {
  return emptyConstr(0)
}

function revealRedeemer(playerSecretHex: string): Data {
  return constr(1, [bytesData(playerSecretHex)])
}

function claimRedeemer(): Data {
  return emptyConstr(2)
}

function expireRedeemer(): Data {
  return emptyConstr(3)
}

/** B1PrizePool actions: FundTreasury=0, TicketIssued=1, TicketRevealed=2, TicketClaimed=3, TicketExpired=4 */

function b1ppTicketRevealedRedeemer(priceUsdm: bigint): Data {
  return constr(2, [priceUsdm])
}

function b1ppTicketClaimedRedeemer(claimedAmount: bigint): Data {
  return constr(3, [claimedAmount])
}

function b1ppTicketExpiredRedeemer(): Data {
  return emptyConstr(4)
}

// ---------------------------------------------------------------------------
// PrizeDatum
// ---------------------------------------------------------------------------

/**
 *  0  pdTicketPolicy
 *  1  pdTicketName
 *  2  pdPlayerCommitment
 *  3  pdPriceUsdm          (USDM sub-units: 100 = 1 USDM)
 *  4  pdCommitment
 *  5  pdGameVersion
 *  6  pdTicketNonce
 *  7  pdPrizeAmount         (USDM sub-units: crystallised payout)
 *  8  pdPaymentPolicy
 *  9  pdPaymentName
 * 10  pdStatus
 * 11  pdResult
 * 12  pdPrizeTier
 * 13  pdBeaconTarget
 * 14  pdBeaconStatus
 * 15  pdBeaconValue
 * 16  pdMcHash
 * 17  pdMateriosContext
 * 18  pdPrizePoolHash       (ScriptHash of B1PrizePool validator)
 * 19  pdIssuedAt            (POSIX ms, immutable)
 * 20  pdExpiresAt           (POSIX ms, immutable)
 */

type PrizeState = { fields: unknown[] }

function decodePrizeDatum(utxo: UTxO): PrizeState | null {
  try {
    const raw = utxo.datum
    if (raw == null) return null
    const parsed = parseData(raw)
    const fields = asFields(parsed)
    if (!fields || fields.length !== 23) return null
    return { fields }
  } catch {
    return null
  }
}

function datumFromFields(fields: unknown[]): Data {
  return constr(0, fields as Data[])
}

/**
 * Public observation boundary for the canonical PRE-RICH prize lifecycle.
 *
 * The mapping is deliberately derived only from on-chain PrizeDatum status and
 * BeaconStatus. It does not inspect wallet/UI intent or infer economic state.
 */
export type ObservedPrizeLifecycle =
  | 'ISSUING'
  | 'AWAITING_FINALITY'
  | 'SETTLING'
  | 'IDLE'

export function observePrizeLifecycle(utxo: UTxO): ObservedPrizeLifecycle {
  const datum = decodePrizeDatum(utxo)
  if (!datum) throw new Error('PrizeDatum not decodable')

  const status = constrIndex(datum.fields[10])
  const beaconStatus = constrIndex(datum.fields[14])

  if (status === 0 && beaconStatus === 0) return 'ISSUING'
  if (status === 0 && beaconStatus === 1) return 'AWAITING_FINALITY'
  if (status === 1) return 'SETTLING'
  if (status === 2) return 'IDLE'

  throw new Error('Unsupported or inconsistent PRE-RICH PrizeDatum lifecycle')
}

// ---------------------------------------------------------------------------
// Prize UTxO lookup
// ---------------------------------------------------------------------------

export async function findPrizeUtxo(
  lucid: any,
  prizeAddress: string,
  ticketPolicyId: string,
  ticketAssetNameHex: string,
): Promise<UTxO | null> {
  const utxos = await lucid.utxosAt(prizeAddress)
  for (const utxo of utxos) {
    const datum = decodePrizeDatum(utxo)
    if (!datum) continue
    const policy = bytesField(datum.fields[0])
    const name = bytesField(datum.fields[1])
    if (policy === ticketPolicyId && name === ticketAssetNameHex) {
      return utxo
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// B1PrizePool UTxO lookup
// ---------------------------------------------------------------------------

export async function findB1PrizePoolUtxo(
  lucid: any,
  b1PrizePoolAddress: string,
): Promise<UTxO | null> {
  const utxos = await lucid.utxosAt(b1PrizePoolAddress)
  const candidates = utxos.filter((utxo: UTxO) => decodeB1PrizePoolDatum(utxo) !== null)
  if (candidates.length > 1) {
    throw new Error('B1PrizePool singleton violation: multiple valid Pool UTxOs found')
  }
  return candidates[0] ?? null
}

// ---------------------------------------------------------------------------
// Reveal reference-script lookup
// ---------------------------------------------------------------------------

async function findReferenceScriptUtxo(
  lucid: any,
  holderAddress: string,
  expectedScript: Script,
  label: string,
): Promise<UTxO> {
  if (!holderAddress) {
    throw new Error(
      `${label} reference-script holder is not configured; canonical Reveal refuses inline-script fallback`,
    )
  }

  const candidates = (await lucid.utxosAt(holderAddress)).filter(
    (utxo: UTxO) => Boolean((utxo as any).scriptRef),
  )

  const expectedHash = lucid.utils.validatorToScriptHash(expectedScript)
  const matching = candidates.filter((utxo: UTxO) => {
    const scriptRef = (utxo as any).scriptRef as Script | undefined
    if (!scriptRef) return false
    try {
      return lucid.utils.validatorToScriptHash(scriptRef) === expectedHash
    } catch {
      return false
    }
  })

  if (matching.length !== 1) {
    throw new Error(
      `${label} reference-script holder must contain exactly one reference script matching ${expectedHash}; found ${matching.length}`,
    )
  }

  return matching[0]
}

// ---------------------------------------------------------------------------
// Ticket lookup
// ---------------------------------------------------------------------------

export async function findTicketUtxoInWallet(
  lucid: any,
  ticketPolicyId: string,
  ticketAssetNameHex: string,
): Promise<UTxO | null> {
  const unit = ticketPolicyId + ticketAssetNameHex
  const utxos = await lucid.wallet.getUtxos()
  for (const utxo of utxos) {
    const assets = utxo.assets
    if (assets && assets[unit] === 1n) return utxo
  }
  return null
}

// ---------------------------------------------------------------------------
// BeaconTarget
// ---------------------------------------------------------------------------

type ClientBeaconTarget = {
  networkId: number
  round: number
  mainchainRef: Uint8Array
  version: Uint8Array
}

function parseBeaconTarget(value: unknown): ClientBeaconTarget {
  const fields = asFields(value)
  if (!fields || fields.length !== 4) {
    throw new Error('pdBeaconTarget not decodable')
  }
  const networkId = integerField(fields[0])
  const round = integerField(fields[1])
  const mainchainRefHex = bytesField(fields[2])
  const versionHex = bytesField(fields[3])
  if (
    networkId === null ||
    round === null ||
    mainchainRefHex === null ||
    versionHex === null
  ) {
    throw new Error('pdBeaconTarget contains invalid fields')
  }
  return {
    networkId,
    round,
    mainchainRef: fromHex(mainchainRefHex),
    version: fromHex(versionHex),
  }
}

// ---------------------------------------------------------------------------
// BeaconRegistry
// ---------------------------------------------------------------------------

type RegistryState = { fields: unknown[] }

function decodeRegistryDatum(utxo: UTxO): RegistryState | null {
  try {
    const raw = utxo.datum
    if (raw == null) return null
    const parsed = parseData(raw)
    const fields = asFields(parsed)
    if (!fields || fields.length !== 7) return null
    return { fields }
  } catch {
    return null
  }
}

function registryRound(datum: RegistryState): number | null {
  return integerField(datum.fields[0])
}

function registryStatus(datum: RegistryState): number | null {
  return constrIndex(datum.fields[2])
}

function pickRegistryUtxo(
  utxos: UTxO[],
  round: number,
  requiredStatus: number,
): UTxO {
  const matches: UTxO[] = []
  for (const utxo of utxos) {
    const datum = decodeRegistryDatum(utxo)
    if (!datum) continue
    if (
      registryRound(datum) === round &&
      registryStatus(datum) === requiredStatus
    ) {
      matches.push(utxo)
    }
  }
  if (matches.length === 1) return matches[0]
  if (matches.length === 0) {
    throw new Error(
      `No BeaconRegistry with round=${round} and status=${requiredStatus}.`,
    )
  }
  throw new Error(
    `Found ${matches.length} BeaconRegistry for round=${round}; expected one.`,
  )
}

// ---------------------------------------------------------------------------
// SyncBeacon
// ---------------------------------------------------------------------------

export async function syncBeacon(opts: {
  prizeAddress: string
  ticketPolicyId: string
  ticketAssetNameHex: string
  registryAddress: string
  table?: PrizeTable
}): Promise<string> {
  const lucid = wallet.getLucid()
  if (!lucid) throw new Error('Wallet not connected')

  const table = opts.table ?? defaultPrizeTable
  const scripts = buildScriptsFromLucid(lucid, table, ORACLE_PUBLISHER_PKH)
  const prizeUtxo = await findPrizeUtxo(
    lucid,
    opts.prizeAddress,
    opts.ticketPolicyId,
    opts.ticketAssetNameHex,
  )
  if (!prizeUtxo) throw new Error('Prize UTxO not found')

  const datum = decodePrizeDatum(prizeUtxo)
  if (!datum) throw new Error('PrizeDatum not decodable')

  if (constrIndex(datum.fields[10]) !== 0) {
    throw new Error('Prize is not Pending')
  }
  if (constrIndex(datum.fields[14]) !== 0) {
    throw new Error('Prize is not BeaconPending')
  }

  const target = parseBeaconTarget(datum.fields[13])
  const registryUtxos = await lucid.utxosAt(opts.registryAddress)
  const registryUtxo = pickRegistryUtxo(registryUtxos, target.round, 1)

  const registryDatum = decodeRegistryDatum(registryUtxo)
  if (!registryDatum) {
    throw new Error('BeaconRegistryDatum not decodable')
  }

  const nextFields = [...datum.fields]
  nextFields[14] = emptyConstr(1)
  nextFields[15] = registryDatum.fields[3]
  nextFields[16] = registryDatum.fields[4]
  nextFields[17] = registryDatum.fields[5]

  const nextDatum = datumFromFields(nextFields)
  const owner = await lucid.wallet.address()

  const tx = await lucid
    .newTx()
    .collectFrom([prizeUtxo], syncBeaconRedeemer())
    .attachSpendingValidator(scripts.prizeValidator as Script)
    .readFrom([registryUtxo])
    .payToContract(
      opts.prizeAddress,
      { inline: Data.to(nextDatum) },
      utxoAssets(prizeUtxo),
    )
    .addSigner(owner)
    .complete()

  return signAndSubmitTx(lucid, tx)
}

// ---------------------------------------------------------------------------
// Reveal — coordinates PrizeValidator + B1PrizePool
// ---------------------------------------------------------------------------

/**
 * Canonical Classic-6 ticket-level Reveal result.
 *
 * G7 requires both independent row results to remain observable. `tier` is
 * only the legacy summary max(row1Tier,row2Tier); `prizeAmount` is the
 * already-capped ticket payout in the established USDM sub-unit encoding.
 */
export type Classic6RevealResult = {
  txHash: string
  tier: number
  prizeAmount: number
  row1Tier: number
  row2Tier: number
  resultHex: string
}

export async function revealPrize(opts: {
  prizeAddress: string
  ticketPolicyId: string
  ticketAssetNameHex: string
  playerSecretHex: string
  b1PrizePoolAddress: string
  table?: PrizeTable
  /** Authoritative Economic Gate admission for this economic transition. */
  economicAdmission: EconomicAdmissionWitness
}): Promise<Classic6RevealResult> {
  const lucid = wallet.getLucid()
  if (!lucid) throw new Error('Wallet not connected')

  const secretHex = opts.playerSecretHex.startsWith('0x')
    ? opts.playerSecretHex.slice(2)
    : opts.playerSecretHex

  if (!/^[0-9a-fA-F]{64}$/.test(secretHex)) {
    throw new Error('playerSecretHex must be 32 bytes (64 hex)')
  }

  const playerSecret = fromHex(secretHex)
  const table = opts.table ?? defaultPrizeTable
  const scripts = buildScriptsFromLucid(lucid, table, ORACLE_PUBLISHER_PKH)
  const b1PrizePoolAddress = opts.b1PrizePoolAddress ?? scripts.b1PrizePoolAddress
  if (!b1PrizePoolAddress) throw new Error('B1PrizePool address cannot be resolved')

  const prizeUtxo = await findPrizeUtxo(
    lucid,
    opts.prizeAddress,
    opts.ticketPolicyId,
    opts.ticketAssetNameHex,
  )
  if (!prizeUtxo) throw new Error('Prize UTxO not found')

  const datum = decodePrizeDatum(prizeUtxo)
  if (!datum) throw new Error('PrizeDatum not decodable')

  if (constrIndex(datum.fields[10]) !== 0) {
    throw new Error('Prize is not Pending')
  }
  if (constrIndex(datum.fields[14]) !== 1) {
    throw new Error('Beacon not Ready: run SyncBeacon first')
  }

  const target = parseBeaconTarget(datum.fields[13])
  const ticketNonce = integerField(datum.fields[6])
  const priceUsdm = integerField(datum.fields[3])
  const gameVersionHex = bytesField(datum.fields[5])
  const beaconValueHex = bytesField(datum.fields[15])
  const mcHashHex = bytesField(datum.fields[16])
  const materiosContextHex = bytesField(datum.fields[17])
  const playerCommitmentHex = bytesField(datum.fields[2])
  const commitmentHex = bytesField(datum.fields[4])
  const ticketNameHex = bytesField(datum.fields[1])

  if (
    ticketNonce === null ||
    priceUsdm === null ||
    !gameVersionHex ||
    !beaconValueHex ||
    !mcHashHex ||
    !materiosContextHex ||
    !playerCommitmentHex ||
    !commitmentHex ||
    !ticketNameHex
  ) {
    throw new Error('PrizeDatum incomplete for Reveal')
  }

  const gameVersion = fromHex(gameVersionHex)
  const beaconValue = fromHex(beaconValueHex)
  const mcHash = fromHex(mcHashHex)
  const materiosContext = fromHex(materiosContextHex)

  const expectedBeacon = await deriveBeacon(
    target.networkId,
    target.round,
    target.mainchainRef,
    mcHash,
    materiosContext,
    target.version,
  )
  if (toHex(expectedBeacon) !== beaconValueHex.toLowerCase()) {
    throw new Error(
      'Beacon mismatch: pdBeaconValue != deriveBeacon(...)',
    )
  }

  const expectedPlayerCommitment = await playerCommitment(
    target.round,
    ticketNonce,
    playerSecret,
  )
  if (
    toHex(expectedPlayerCommitment) !==
    playerCommitmentHex.toLowerCase()
  ) {
    throw new Error('playerSecret does not match pdPlayerCommitment')
  }

  const ticketSeed = await deriveTicketSeed(
    target.round,
    ticketNonce,
    playerSecret,
    beaconValue,
    gameVersion,
  )
  const symbolsSeed = await deriveSymbolsSeed(ticketSeed)
  const symbols = await generateSymbols(symbolsSeed)
  if (symbols.length !== 6) {
    throw new Error('generateSymbols must produce 6 symbols')
  }

  const digest = await sha256(symbolsSeed)
  const expectedResult = await sha256(
    new Uint8Array([...field(digest), ...field(symbols)]),
  )
  const row1Tier = classifyRowTier(symbols.slice(0, 3))
  const row2Tier = classifyRowTier(symbols.slice(3, 6))
  const tier = Math.max(row1Tier, row2Tier)
  const prizeAmount = rowPayoutTotal(table, row1Tier, row2Tier, priceUsdm)

  // Update PrizeDatum
  const nextFields = [...datum.fields]
  nextFields[7] = BigInt(prizeAmount)
  nextFields[10] = emptyConstr(1) // Revealed
  nextFields[11] = toHex(expectedResult)
  nextFields[12] = BigInt(tier)
  nextFields[21] = BigInt(row1Tier)
  nextFields[22] = BigInt(row2Tier)

  const nextDatum = datumFromFields(nextFields)
  const owner = await lucid.wallet.address()

  // Both Reveal validators are supplied as reference scripts. The canonical
  // path intentionally has no inline-script fallback because the historical
  // inline construction exceeds the Cardano transaction-size ceiling.
  const prizeValidatorReferenceUtxo = await findReferenceScriptUtxo(
    lucid,
    PRIZE_VALIDATOR_REFERENCE_ADDRESS,
    scripts.prizeValidator as Script,
    'PrizeValidator',
  )
  const b1PrizePoolReferenceUtxo = await findReferenceScriptUtxo(
    lucid,
    B1_PRIZE_POOL_REFERENCE_ADDRESS,
    scripts.b1PrizePool as Script,
    'B1PrizePool',
  )

  // B1PrizePool: deterministic reserve derivation from PrizeDatum's pdPriceUsdm
  const b1ppUtxo = await findB1PrizePoolUtxo(lucid, b1PrizePoolAddress)
  if (!b1ppUtxo) throw new Error('B1PrizePool UTxO not found')

  const b1ppDatum = decodeB1PrizePoolDatum(b1ppUtxo)
  if (!b1ppDatum) throw new Error('B1PrizePool datum not decodable')

  // Build next B1PrizePool datum with deterministic reserve
  const nextB1ppFields = [...b1ppDatum.fields]
  // Deterministic: reserveRelease = priceUsdm (same formula as TicketIssued)
  nextB1ppFields[2] = BigInt((b1ppInt(b1ppDatum, 2) ?? 0) - priceUsdm) // ppUnresolvedReserve
  nextB1ppFields[3] = BigInt((b1ppInt(b1ppDatum, 3) ?? 0) - 1) // ppUnresolvedTicketCount
  nextB1ppFields[1] = BigInt((b1ppInt(b1ppDatum, 1) ?? 0) + prizeAmount) // ppPendingLiabilities
  const nextB1ppDatum = datumFromFields(nextB1ppFields)

  // The B1 Claim guard requires the physical Pool tUSDM decrease to equal
  // the exact direct-USDM payout. Preserve all other Pool assets unchanged.
  const nextB1ppAssets = { ...utxoAssets(b1ppUtxo) }
  const poolTusdmBalance = nextB1ppAssets[tusdmUnit] ?? 0n
  if (poolTusdmBalance < expectedTusdmAtoms) {
    throw new Error(
      'PrizePool does not hold enough configured tUSDM for the exact direct-USDM Claim',
    )
  }
  const remainingPoolTusdm = poolTusdmBalance - expectedTusdmAtoms
  if (remainingPoolTusdm === 0n) {
    delete nextB1ppAssets[tusdmUnit]
  } else {
    nextB1ppAssets[tusdmUnit] = remainingPoolTusdm
  }

  const tx = await lucid
    .newTx()
    // Use the exact deployed reference scripts; never inline the validators.
    .readFrom([prizeValidatorReferenceUtxo, b1PrizePoolReferenceUtxo])
    // PrizeValidator: spend and update
    .collectFrom([prizeUtxo], revealRedeemer(secretHex))
    // B1PrizePool: spend and update with deterministic priceUsdm
    .collectFrom([b1ppUtxo], b1ppTicketRevealedRedeemer(BigInt(priceUsdm)))
    // Output: updated PrizeDatum
    .payToContract(
      opts.prizeAddress,
      { inline: Data.to(nextDatum) },
      utxoAssets(prizeUtxo),
    )
    // Output: updated B1PrizePool datum
    .payToContract(
      b1PrizePoolAddress,
      { inline: Data.to(nextB1ppDatum) },
      utxoAssets(b1ppUtxo),
    )
    .addSigner(owner)
    .complete()

  const txHash = await signAndSubmitEconomicTx(lucid, tx, opts.economicAdmission, [
    `${prizeUtxo.txHash}#${prizeUtxo.outputIndex}`,
    `${b1ppUtxo.txHash}#${b1ppUtxo.outputIndex}`,
  ], [
    `${b1ppUtxo.txHash}#${b1ppUtxo.outputIndex}`,
  ], 'Reveal')

  return {
    txHash,
    tier,
    prizeAmount,
    row1Tier,
    row2Tier,
    resultHex: toHex(expectedResult),
  }
}

// ---------------------------------------------------------------------------
// Certified ticket observation — read-only UI boundary
// ---------------------------------------------------------------------------

export async function loadCertifiedTicketState(opts: {
  assetId: string
}): Promise<CertifiedTicketState> {
  const lucid = wallet.getLucid()
  if (!lucid) throw new Error('Wallet not connected')

  const assetId = opts.assetId.replace(/^0x/i, '').toLowerCase()
  if (assetId.length < 57 || !/^[0-9a-f]+$/.test(assetId)) {
    throw new Error('assetId must contain a policy id followed by a token name')
  }

  const ticketPolicyId = assetId.slice(0, 56)
  const ticketAssetNameHex = assetId.slice(56)
  if (!ticketAssetNameHex) {
    throw new Error('assetId is missing ticket asset name')
  }

  const scripts = buildScriptsFromLucid(
    lucid,
    defaultPrizeTable,
    ORACLE_PUBLISHER_PKH,
  )
  if (!scripts.prizeAddress) {
    throw new Error('Prize address cannot be resolved')
  }

  const ticketUtxo = await findTicketUtxoInWallet(
    lucid,
    ticketPolicyId,
    ticketAssetNameHex,
  )
  if (!ticketUtxo) {
    throw new Error('Certified ticket NFT is not currently held by the connected wallet')
  }

  assertObservedTicketNft(ticketUtxo.assets, ticketPolicyId, ticketAssetNameHex)

  const prizeUtxo = await findPrizeUtxo(
    lucid,
    scripts.prizeAddress,
    ticketPolicyId,
    ticketAssetNameHex,
  )
  if (!prizeUtxo) {
    throw new Error('Certified ticket PrizeDatum not found')
  }

  const datum = decodePrizeDatum(prizeUtxo)
  if (!datum) {
    throw new Error('Certified ticket PrizeDatum not decodable')
  }

  const statusIndex = constrIndex(datum.fields[10])
  const status =
    statusIndex === 0 ? 'Pending'
    : statusIndex === 1 ? 'Revealed'
    : statusIndex === 2 ? 'Claimed'
    : null
  if (!status) {
    throw new Error('Certified ticket has unknown PrizeStatus')
  }

  const target = parseBeaconTarget(datum.fields[13])
  const priceUsdm = integerField(datum.fields[3])
  const ticketNonce = integerField(datum.fields[6])
  const prizeAmount = integerField(datum.fields[7])
  const prizeTier = integerField(datum.fields[12])
  const issuedAt = integerField(datum.fields[19])
  const expiresAt = integerField(datum.fields[20])
  const row1Tier = integerField(datum.fields[21])
  const row2Tier = integerField(datum.fields[22])

  const commitment = bytesField(datum.fields[4])
  const gameVersion = bytesField(datum.fields[5])
  const beaconStatusIndex = constrIndex(datum.fields[14])
  const beaconStatus = beaconStatusIndex === 0 ? 'Pending' : beaconStatusIndex === 1 ? 'Ready' : null
  const mcHash = bytesField(datum.fields[16])
  const materiosContext = bytesField(datum.fields[17])
  const result = bytesField(datum.fields[11])

  if (
    priceUsdm === null ||
    ticketNonce === null ||
    prizeAmount === null ||
    prizeTier === null ||
    issuedAt === null ||
    expiresAt === null ||
    row1Tier === null ||
    row2Tier === null ||
    commitment === null ||
    gameVersion === null ||
    result === null ||
    !beaconStatus
  ) {
    throw new Error('Certified ticket PrizeDatum has incomplete state')
  }

  const purchaseTxHash =
    typeof prizeUtxo.txHash === 'string' ? prizeUtxo.txHash : undefined

  return certifyTicketBinding({
    walletAssetPolicyId: ticketPolicyId,
    walletAssetNameHex: ticketAssetNameHex,
    datum: {
      ticketPolicy: bytesField(datum.fields[0]) ?? '',
      ticketName: bytesField(datum.fields[1]) ?? '',
      priceUsdm: BigInt(priceUsdm),
      commitment,
      gameVersion,
      ticketNonce: BigInt(ticketNonce),
      status,
      result,
      prizeTier: BigInt(prizeTier),
      prizeAmount: BigInt(prizeAmount),
      issuedAt: BigInt(issuedAt),
      expiresAt: BigInt(expiresAt),
      row1Tier: BigInt(row1Tier),
      row2Tier: BigInt(row2Tier),
      beaconTarget: JSON.stringify(target),
      provenance: {
        beaconStatus,
        mcHash: mcHash || undefined,
        materiosContext: materiosContext || undefined,
      },
    },
    purchaseTxHash,
    verificationReference: purchaseTxHash
      ? purchaseTxHash + '#' + String(prizeUtxo.outputIndex)
      : undefined,
  })
}

// ---------------------------------------------------------------------------
// Claim — coordinates PrizeValidator + B1PrizePool
// ---------------------------------------------------------------------------

export type ExactSettlementValue = Record<string, bigint>

function validateSettlementValue(
  settlementValue: ExactSettlementValue | undefined,
): ExactSettlementValue {
  if (!settlementValue || Object.keys(settlementValue).length === 0) {
    throw new Error(
      'Exact settlement quote required: provide a settlement asset quantity whose verified USDM value equals pdPrizeAmount',
    )
  }

  for (const [unit, quantity] of Object.entries(settlementValue)) {
    if (!unit || quantity <= 0n) {
      throw new Error(
        'Invalid settlement value: asset quantities must be positive',
      )
    }
  }

  return settlementValue
}

export async function claimPrize(opts: {
  /** Authoritative Economic Gate admission for this economic transition. */
  economicAdmission: EconomicAdmissionWitness
  prizeAddress: string
  ticketPolicyId: string
  ticketAssetNameHex: string
  b1PrizePoolAddress?: string
  settlementValue?: ExactSettlementValue
  settlementQuote?: CertifiedSettlementQuote
  table?: PrizeTable
}): Promise<string> {
  const lucid = wallet.getLucid()
  if (!lucid) throw new Error('Wallet not connected')

  const table = opts.table ?? defaultPrizeTable
  const scripts = buildScriptsFromLucid(lucid, table, ORACLE_PUBLISHER_PKH)
  const b1PrizePoolAddress =
    opts.b1PrizePoolAddress ?? scripts.b1PrizePoolAddress
  if (!b1PrizePoolAddress) {
    throw new Error('B1PrizePool address cannot be resolved')
  }
  const prizeUtxo = await findPrizeUtxo(
    lucid,
    opts.prizeAddress,
    opts.ticketPolicyId,
    opts.ticketAssetNameHex,
  )
  if (!prizeUtxo) throw new Error('Prize UTxO not found')

  const ticketUtxo = await findTicketUtxoInWallet(
    lucid,
    opts.ticketPolicyId,
    opts.ticketAssetNameHex,
  )
  if (!ticketUtxo) throw new Error('Ticket NFT not found in wallet')

  const datum = decodePrizeDatum(prizeUtxo)
  if (!datum) throw new Error('PrizeDatum not decodable')

  if (constrIndex(datum.fields[10]) !== 1) {
    throw new Error('Prize not yet Revealed')
  }

  const prizeAmount = integerField(datum.fields[7])
  if (prizeAmount === null || prizeAmount <= 0) {
    throw new Error('PrizeAmount <= 0: losing ticket or invalid payout')
  }

  const expiresAt = integerField(datum.fields[20])
  if (expiresAt === null) {
    throw new Error('pdExpiresAt missing')
  }
  if (Date.now() > expiresAt) {
    throw new Error(
      'Claim window closed. Historical reveal OK; economic claim no.',
    )
  }

  const settlementValue = opts.settlementQuote
    ? (() => {
        assertSettlementQuoteMatchesPrize(
          opts.settlementQuote,
          BigInt(prizeAmount),
        )
        return opts.settlementQuote.assetMap
      })()
    : validateSettlementValue(opts.settlementValue)

  if (
    !/^[0-9a-fA-F]{56}$/.test(TUSDM_POLICY_ID) ||
    !/^(?:[0-9a-fA-F]{2}){1,32}$/.test(TUSDM_TOKEN_NAME_HEX)
  ) {
    throw new Error('Configured tUSDM asset identity is missing or invalid')
  }

  const tusdmUnit =
    TUSDM_POLICY_ID.toLowerCase() + TUSDM_TOKEN_NAME_HEX.toLowerCase()
  const expectedTusdmAtoms =
    BigInt(prizeAmount) * 10_000n
  if (
    Object.keys(settlementValue).length !== 1 ||
    settlementValue[tusdmUnit] !== expectedTusdmAtoms
  ) {
    throw new Error(
      'Direct-USDM Claim requires exactly pdPrizeAmount × 10,000 atoms of configured tUSDM; no alternative settlement asset or extra payout asset is allowed',
    )
  }

  const buyer = await lucid.wallet.address()

  // PrizeValidator constructs the claimant enterprise address from the ticket
  // owner's payment credential. Send the exact configured tUSDM payout there;
  // return the ticket NFT to the original wallet address separately.
  const buyerPaymentCredential = lucid.utils.paymentCredentialOf(buyer)
  if (!buyerPaymentCredential || buyerPaymentCredential.type !== 'Key') {
    throw new Error('Claim requires a wallet address with a payment key credential')
  }
  const claimantAddress = lucid.utils.credentialToAddress(buyerPaymentCredential)
  if (claimantAddress === buyer) {
    throw new Error(
      'Claim requires a wallet address distinct from the enterprise settlement address so the returned ticket NFT cannot enter the payout valuation',
    )
  }

  // Both Claim validators use deployed reference scripts. Keeping the two
  // large validator programs out of the transaction body preserves the same
  // Cardano transaction-size boundary already enforced for Reveal.
  const prizeValidatorReferenceUtxo = await findReferenceScriptUtxo(
    lucid,
    PRIZE_VALIDATOR_REFERENCE_ADDRESS,
    scripts.prizeValidator as Script,
    'PrizeValidator',
  )
  const b1PrizePoolReferenceUtxo = await findReferenceScriptUtxo(
    lucid,
    B1_PRIZE_POOL_REFERENCE_ADDRESS,
    scripts.b1PrizePool as Script,
    'B1PrizePool',
  )

  const nextFields = [...datum.fields]
  nextFields[10] = emptyConstr(2) // Claimed
  const nextDatum = datumFromFields(nextFields)

  // B1PrizePool: find and update
  const b1ppUtxo = await findB1PrizePoolUtxo(lucid, b1PrizePoolAddress)
  if (!b1ppUtxo) throw new Error('B1PrizePool UTxO not found')

  const b1ppDatum = decodeB1PrizePoolDatum(b1ppUtxo)
  if (!b1ppDatum) throw new Error('B1PrizePool datum not decodable')

  const pendingLiabilities = b1ppInt(b1ppDatum, 1) ?? 0
  if (prizeAmount > pendingLiabilities) {
    throw new Error('PrizeAmount exceeds pending liabilities')
  }

  // Build next B1PrizePool datum
  const nextB1ppFields = [...b1ppDatum.fields]
  nextB1ppFields[0] = BigInt((b1ppInt(b1ppDatum, 0) ?? 0) - prizeAmount) // ppTotalLiquidity
  nextB1ppFields[1] = BigInt(pendingLiabilities - prizeAmount) // ppPendingLiabilities
  const nextB1ppDatum = datumFromFields(nextB1ppFields)

  const tx = await lucid
    .newTx()
    // PrizeValidator + B1PrizePool are supplied as reference scripts.
    .readFrom([prizeValidatorReferenceUtxo, b1PrizePoolReferenceUtxo])
    .collectFrom([prizeUtxo], claimRedeemer())
    .collectFrom([b1ppUtxo], b1ppTicketClaimedRedeemer(BigInt(prizeAmount)))
    // Ticket NFT: spend to prove ownership (NFT returns to buyer, not burned)
    .collectFrom([ticketUtxo])
    // Output: updated PrizeDatum (Claimed)
    .payToContract(
      opts.prizeAddress,
      { inline: Data.to(nextDatum) },
      utxoAssets(prizeUtxo),
    )
    // Output: updated B1PrizePool datum
    .payToContract(
      b1PrizePoolAddress,
      { inline: Data.to(nextB1ppDatum) },
      nextB1ppAssets,
    )
    // The Pool tUSDM reduction and claimant payout use the same fixed
    // direct-USDM quantity; B1 independently verifies the full input set.
    .payToAddress(claimantAddress, settlementValue)
    // Ticket NFT back to the owner's original wallet address (including stake credential).
    .payToAddress(buyer, { [opts.ticketPolicyId + opts.ticketAssetNameHex]: 1n })
    .addSigner(buyer)
    .validTo(expiresAt)
    .complete()

  return signAndSubmitEconomicTx(lucid, tx, opts.economicAdmission, [
    `${prizeUtxo.txHash}#${prizeUtxo.outputIndex}`,
    `${b1ppUtxo.txHash}#${b1ppUtxo.outputIndex}`,
    `${ticketUtxo.txHash}#${ticketUtxo.outputIndex}`,
  ], [
    `${b1ppUtxo.txHash}#${b1ppUtxo.outputIndex}`,
  ], 'Claim')
}

// ---------------------------------------------------------------------------
// Expire — permissionless post-expiry dissolution
// ---------------------------------------------------------------------------

export async function expirePrize(opts: {
  /** Authoritative Economic Gate admission for this economic transition. */
  economicAdmission: EconomicAdmissionWitness
  prizeAddress: string
  ticketPolicyId: string
  ticketAssetNameHex: string
  b1PrizePoolAddress?: string
  table?: PrizeTable
}): Promise<string> {
  const lucid = wallet.getLucid()
  if (!lucid) throw new Error('Wallet not connected')

  const table = opts.table ?? defaultPrizeTable
  const scripts = buildScriptsFromLucid(lucid, table, ORACLE_PUBLISHER_PKH)
  const b1PrizePoolAddress =
    opts.b1PrizePoolAddress ?? scripts.b1PrizePoolAddress
  if (!b1PrizePoolAddress) {
    throw new Error('B1PrizePool address cannot be resolved')
  }

  const prizeUtxo = await findPrizeUtxo(
    lucid,
    opts.prizeAddress,
    opts.ticketPolicyId,
    opts.ticketAssetNameHex,
  )
  if (!prizeUtxo) throw new Error('Prize UTxO not found')

  const datum = decodePrizeDatum(prizeUtxo)
  if (!datum) throw new Error('PrizeDatum not decodable')

  const statusIndex = constrIndex(datum.fields[10])
  const beaconStatusIndex = constrIndex(datum.fields[14])
  const priceUsdm = integerField(datum.fields[3])
  const prizeAmount = integerField(datum.fields[7])
  const expiresAt = integerField(datum.fields[20])
  if (priceUsdm === null || prizeAmount === null || priceUsdm <= 0) {
    throw new Error('EXPIRE requires a valid positive ticket price and payout')
  }
  if (expiresAt === null || !Number.isSafeInteger(expiresAt) || expiresAt < 0) {
    throw new Error('EXPIRE requires a valid expiresAt')
  }

  const expiryStatus =
    statusIndex === 0 ? 'Pending'
    : statusIndex === 1 ? 'Revealed'
    : statusIndex === 2 ? 'Claimed'
    : null
  if (!expiryStatus) throw new Error('EXPIRE requires a known PrizeDatum status')
  if (
    (expiryStatus === 'Pending' && beaconStatusIndex !== 0 && beaconStatusIndex !== 1) ||
    (expiryStatus === 'Revealed' && beaconStatusIndex !== 1)
  ) {
    throw new Error('EXPIRE PrizeDatum has an inconsistent beacon lifecycle')
  }

  const poolUtxo =
    await findB1PrizePoolUtxo(lucid, b1PrizePoolAddress)
  if (!poolUtxo) throw new Error('B1PrizePool UTxO not found')

  const poolDatum = decodeB1PrizePoolDatum(poolUtxo)
  if (!poolDatum) throw new Error('B1PrizePool datum not decodable')

  const poolFields = [...poolDatum.fields]
  // B1 field layout:
  //   0 totalLiquidity
  //   1 pendingLiabilities
  //   2 unresolvedReserve
  //   3 unresolvedTicketCount
  const pendingLiabilities = b1ppInt(poolDatum, 1)
  const unresolvedReserve = b1ppInt(poolDatum, 2)
  const currentCount = b1ppInt(poolDatum, 3)
  if (
    pendingLiabilities === null ||
    unresolvedReserve === null ||
    currentCount === null
  ) {
    throw new Error('B1PrizePool datum has incomplete expiry accounting')
  }

  const expiryAccounting = deriveExpiryAccounting({
    status: expiryStatus,
    ticketPriceUsdm: BigInt(priceUsdm),
    prizeAmountUsdm: BigInt(prizeAmount),
    pendingLiabilities: BigInt(pendingLiabilities),
    unresolvedReserve: BigInt(unresolvedReserve),
    unresolvedTicketCount: BigInt(currentCount),
  })
  poolFields[1] = expiryAccounting.pendingLiabilities
  poolFields[2] = expiryAccounting.unresolvedReserve
  poolFields[3] = expiryAccounting.unresolvedTicketCount

  const nextPoolDatum = datumFromFields(poolFields)
  const executor = await lucid.wallet.address()

  // Expire uses the same reference-script realization as Reveal/Claim; no
  // inline validator fallback is permitted because both scripts are large.
  const prizeValidatorReferenceUtxo = await findReferenceScriptUtxo(
    lucid,
    PRIZE_VALIDATOR_REFERENCE_ADDRESS,
    scripts.prizeValidator as Script,
    'PrizeValidator',
  )
  const b1PrizePoolReferenceUtxo = await findReferenceScriptUtxo(
    lucid,
    B1_PRIZE_POOL_REFERENCE_ADDRESS,
    scripts.b1PrizePool as Script,
    'B1PrizePool',
  )

  const prizeAssets = utxoAssets(prizeUtxo)
  const nonLovelaceAssets = Object.entries(prizeAssets).filter(
    ([unit, quantity]) => unit !== 'lovelace' && quantity !== 0n,
  )
  if (nonLovelaceAssets.length > 0) {
    throw new Error(
      'EXPIRE Prize UTxO must contain only execution-collateral ADA',
    )
  }
  const prizeCollateral = {
    lovelace: prizeAssets.lovelace ?? 0n,
  }

  const tx = await lucid
    .newTx()
    .readFrom([prizeValidatorReferenceUtxo, b1PrizePoolReferenceUtxo])
    .collectFrom(
      [prizeUtxo],
      expireRedeemer(),
    )
    .collectFrom(
      [poolUtxo],
      b1ppTicketExpiredRedeemer(),
    )
    // The Prize UTxO carries execution/min-UTxO ADA, while the ticket NFT
    // remains independently held by its owner. Returning this physical
    // collateral to the permissionless executor does not alter USDM
    // economic accounting.
    .payToAddress(
      executor,
      prizeCollateral,
    )
    .payToContract(
      b1PrizePoolAddress,
      {
        inline: Data.to(nextPoolDatum),
      },
      poolUtxo.assets,
    )
    .addSigner(executor)
    .validFrom(expiresAt)
    .complete()

  return signAndSubmitEconomicTx(lucid, tx, opts.economicAdmission, [
    `${prizeUtxo.txHash}#${prizeUtxo.outputIndex}`,
    `${poolUtxo.txHash}#${poolUtxo.outputIndex}`,
  ], [
    `${poolUtxo.txHash}#${poolUtxo.outputIndex}`,
  ], 'Expire')
}

// ---------------------------------------------------------------------------
// Player secret validation
// ---------------------------------------------------------------------------

export function validatePlayerSecretHex(value: string): Uint8Array {
  const clean = value.startsWith('0x') ? value.slice(2) : value
  if (clean.length !== 64 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error('playerSecretHex must be exactly 32 bytes')
  }
  return fromHex(clean)
}

export default {
  findPrizeUtxo,
  findB1PrizePoolUtxo,
  findTicketUtxoInWallet,
  syncBeacon,
  revealPrize,
  claimPrize,
  expirePrize,
  validatePlayerSecretHex,
}
