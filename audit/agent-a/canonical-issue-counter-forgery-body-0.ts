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
        error: String(error),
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
    endpoints: attempts.map((attempt: any) => ({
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

