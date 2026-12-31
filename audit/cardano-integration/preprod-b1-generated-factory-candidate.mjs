import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

import { Constr, applyParamsToScript } from 'lucid-cardano'
import {
  mintingPolicyToId,
  validatorToAddress,
  validatorToScriptHash,
} from '@lucid-evolution/lucid'


const OUTPUT_DIR = 'audit/yaci-evidence'
const HISTORICAL = `${OUTPUT_DIR}/historical-preprod/preprod-b1-script-provenance.json`
const ORACLE_TOKEN_NAME_HEX = '4f5241434c45'
const POOL_TOKEN_NAME_HEX = '504f4f4c2d444952454354'

const SCRIPT_PAIRS = [
  { name: 'Treasury', runtime: 'src/plutusScripts/treasury.plutus.json', exported: 'plutus/out/treasury.plutus.json' },
  { name: 'CounterValidator', runtime: 'src/plutusScripts/counterValidator.plutus.json', exported: 'plutus/out/counterValidator.plutus.json' },
  { name: 'BeaconRegistry', runtime: 'src/plutusScripts/beaconRegistry.plutus.json', exported: 'plutus/out/beaconRegistry.plutus.json' },
  { name: 'PrizeValidator', runtime: 'src/plutusScripts/prizeValidatorFactory.plutus.json', exported: 'plutus/out/prizeValidatorFactory.plutus.json' },
  { name: 'B1PrizePool', runtime: 'src/plutusScripts/b1PrizePoolFactory.plutus.json', exported: 'plutus/out/b1PrizePoolFactory.plutus.json' },
  { name: 'MintPolicy', runtime: 'src/plutusScripts/mintPolicyFactory.plutus.json', exported: 'plutus/out/mintPolicyFactory.plutus.json' },
]

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

function readEnvelope(path, label) {
  return readFile(path).then(bytes => {
    const envelope = JSON.parse(bytes.toString('utf8'))
    if (envelope?.type !== 'PlutusScriptV2') throw new Error(`${label}: expected PlutusScriptV2`)
    if (typeof envelope.cborHex !== 'string' || !/^(?:[0-9a-f]{2})+$/i.test(envelope.cborHex)) {
      throw new Error(`${label}: invalid cborHex`)
    }
    const scriptBytes = Buffer.from(envelope.cborHex, 'hex')
    if (scriptBytes.length === 0) throw new Error(`${label}: empty script`)
    return { envelope, raw: bytes, scriptBytes }
  })
}

function scriptFromFactory(envelope, params) {
  return {
    type: 'PlutusV2',
    script: applyParamsToScript(envelope.cborHex, params),
  }
}

async function prizeTableToData() {
  // Read the canonical default PrizeTable declaration without importing
  // gameRules.ts and its extensionless './beacon' dependency.
  const source = await readFile('src/gameRules.ts', 'utf8')
  const marker = 'export const defaultPrizeTable: PrizeTable = {'
  const start = source.indexOf(marker)
  if (start < 0) throw new Error('Could not locate canonical defaultPrizeTable in src/gameRules.ts')
  const openBrace = source.indexOf('{', start)
  const closeBrace = source.indexOf('}', openBrace + 1)
  if (openBrace < 0 || closeBrace < 0) throw new Error('Malformed defaultPrizeTable declaration')

  const values = new Map()
  const entries = source.slice(openBrace + 1, closeBrace).split(String.fromCharCode(10))
  for (const line of entries) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const colon = trimmed.indexOf(':')
    if (colon < 0) throw new Error(`Malformed defaultPrizeTable entry: ${trimmed}`)
    const key = trimmed.slice(0, colon).trim()
    const tier = key.startsWith('tier') ? Number(key.slice(4)) : Number.NaN
    const rawValue = trimmed.slice(colon + 1).trim()
    const numericValue = rawValue.endsWith(',') ? rawValue.slice(0, -1).trim() : rawValue
    const decimalOnly = numericValue.length > 0 &&
      Array.from(numericValue).every(character => character >= '0' && character <= '9')
    if (![1, 2, 3, 4, 5].includes(tier) || !decimalOnly) {
      throw new Error(`Unsupported defaultPrizeTable entry: ${trimmed}`)
    }
    if (values.has(tier)) throw new Error(`Duplicate defaultPrizeTable tier ${tier}`)
    values.set(tier, BigInt(numericValue))
  }

  if (values.size !== 5 || [1, 2, 3, 4, 5].some(tier => !values.has(tier))) {
    throw new Error('Canonical defaultPrizeTable must define exactly tiers 1 through 5')
  }
  return new Constr(0, [1, 2, 3, 4, 5].map(tier => values.get(tier)))
}

async function deriveTopology(directory, label, params) {
  const root = directory === 'runtime' ? 'src/plutusScripts' : 'plutus/out'
  const [treasuryEnv, counterEnv, registryEnv, prizeEnv, b1Env, mintEnv] = await Promise.all([
    readEnvelope(`${root}/treasury.plutus.json`, `${label} Treasury`),
    readEnvelope(`${root}/counterValidator.plutus.json`, `${label} CounterValidator`),
    readEnvelope(`${root}/beaconRegistry.plutus.json`, `${label} BeaconRegistry`),
    readEnvelope(`${root}/prizeValidatorFactory.plutus.json`, `${label} PrizeValidator factory`),
    readEnvelope(`${root}/b1PrizePoolFactory.plutus.json`, `${label} B1PrizePool factory`),
    readEnvelope(`${root}/mintPolicyFactory.plutus.json`, `${label} MintPolicy factory`),
  ])

  const treasury = { type: 'PlutusV2', script: treasuryEnv.envelope.cborHex }
  const counter = { type: 'PlutusV2', script: counterEnv.envelope.cborHex }
  const registry = { type: 'PlutusV2', script: registryEnv.envelope.cborHex }
  const treasuryHash = validatorToScriptHash(treasury)
  const counterHash = validatorToScriptHash(counter)
  const registryHash = validatorToScriptHash(registry)
  const oracleStateIdentity = new Constr(0, [
    params.oracleStatePolicyId,
    ORACLE_TOKEN_NAME_HEX,
  ])

  const prize = scriptFromFactory(prizeEnv.envelope, [
    registryHash,
    await prizeTableToData(),
    oracleStateIdentity,
    params.oraclePublisherPkh,
  ])
  const prizeHash = validatorToScriptHash(prize)
  const prizeAddress = validatorToAddress('Preprod', prize)

  const b1 = scriptFromFactory(b1Env.envelope, [
    prizeHash,
    oracleStateIdentity,
    params.oraclePublisherPkh,
    params.poolAuthorityPolicyId,
    POOL_TOKEN_NAME_HEX,
  ])
  const b1PrizePoolHash = validatorToScriptHash(b1)
  const b1PrizePoolAddress = validatorToAddress('Preprod', b1)

  const mintPolicy = scriptFromFactory(mintEnv.envelope, [
    counterHash,
    prizeHash,
    registryHash,
    treasuryHash,
    b1PrizePoolHash,
    oracleStateIdentity,
    params.oraclePublisherPkh,
  ])
  const ticketPolicyId = mintingPolicyToId(mintPolicy)

  return {
    hashes: {
      treasuryHash,
      counterHash,
      registryHash,
      prizeHash,
      b1PrizePoolHash,
      ticketPolicyId,
    },
    addresses: { prizeAddress, b1PrizePoolAddress },
    parameterizedScriptBytes: {
      prizeValidator: Buffer.from(prize.script, 'hex').length,
      b1PrizePool: Buffer.from(b1.script, 'hex').length,
      mintPolicy: Buffer.from(mintPolicy.script, 'hex').length,
    },
    parameterizedScriptSha256: {
      prizeValidator: sha256(Buffer.from(prize.script, 'hex')),
      b1PrizePool: sha256(Buffer.from(b1.script, 'hex')),
      mintPolicy: sha256(Buffer.from(mintPolicy.script, 'hex')),
    },
  }
}

async function main() {
  const historical = JSON.parse((await readFile(HISTORICAL, 'utf8')))
  if (
    historical?.schema !== 'IMMORTAL-PREPROD-B1-SCRIPT-PROVENANCE-v0.1' ||
    historical?.status !== 'PASS' ||
    historical?.network !== 'cardano-preprod'
  ) {
    throw new Error('Historical Preprod provenance packet is not the expected successful read-only evidence')
  }

  const params = {
    oracleStatePolicyId: historical.derived.oracleStatePolicyId,
    oraclePublisherPkh: historical.derived.oraclePublisherPkh,
    poolAuthorityPolicyId: historical.derived.poolAuthorityPolicyId,
  }
  for (const [key, value] of Object.entries(params)) {
    if (typeof value !== 'string' || value.length === 0) throw new Error(`Missing historical parameter: ${key}`)
  }

  const artifacts = {}
  for (const pair of SCRIPT_PAIRS) {
    const [runtime, exported] = await Promise.all([
      readEnvelope(pair.runtime, `${pair.name} runtime mirror`),
      readEnvelope(pair.exported, `${pair.name} fresh export`),
    ])
    artifacts[pair.name] = {
      runtimeJsonBytes: runtime.raw.length,
      exportedJsonBytes: exported.raw.length,
      runtimeScriptBytes: runtime.scriptBytes.length,
      exportedScriptBytes: exported.scriptBytes.length,
      runtimeJsonSha256: sha256(runtime.raw),
      exportedJsonSha256: sha256(exported.raw),
      runtimeScriptSha256: sha256(runtime.scriptBytes),
      exportedScriptSha256: sha256(exported.scriptBytes),
      byteForByteParity: runtime.raw.equals(exported.raw),
    }
  }

  const [runtime, exported] = await Promise.all([
    deriveTopology('runtime', 'runtime', params),
    deriveTopology('exported', 'fresh Haskell export', params),
  ])

  const historicalChecks = {
    runtimePrizeHashMatches: runtime.hashes.prizeHash === historical.derived.prizeHash,
    runtimePoolHashMatches: runtime.hashes.b1PrizePoolHash === historical.derived.b1PrizePoolHash,
    runtimePrizeAddressMatches: runtime.addresses.prizeAddress === historical.derived.prizeAddress,
    runtimePoolAddressMatches: runtime.addresses.b1PrizePoolAddress === historical.derived.b1PrizePoolAddress,
  }
  const historicalBaselineReproduced = Object.values(historicalChecks).every(Boolean)
  if (!historicalBaselineReproduced) {
    throw new Error('Could not reproduce the archived Preprod parameterized topology from the current runtime mirrors; refusing candidate migration classification')
  }

  const observed = historical.observed
  const candidate = {
    prizeHash: exported.hashes.prizeHash,
    prizeAddress: exported.addresses.prizeAddress,
    b1PrizePoolHash: exported.hashes.b1PrizePoolHash,
    b1PrizePoolAddress: exported.addresses.b1PrizePoolAddress,
    ticketPolicyId: exported.hashes.ticketPolicyId,
  }
  const candidateMatchesHistoricalDeployment =
    candidate.prizeHash === observed.prize.scriptHash &&
    candidate.b1PrizePoolHash === observed.pool.scriptHash &&
    candidate.prizeAddress === observed.prize.address &&
    candidate.b1PrizePoolAddress === observed.pool.address

  const result = {
    schema: 'IMMORTAL-PREPROD-GENERATED-FACTORY-TOPOLOGY-COMPARISON-v0.1',
    status: 'COMPARISON_COMPLETE',
    classification: candidateMatchesHistoricalDeployment ? 'HISTORICAL_PARAMETERIZED_IDENTITIES_STABLE' : 'HISTORICAL_PARAMETERIZED_IDENTITIES_CHANGE_MIGRATION_REVIEW_REQUIRED',
    mode: 'READ_ONLY_OFFLINE_REDERIVATION_FROM_ARCHIVED_PREPROD_EVIDENCE',
    workflow: {
      sourceCommit: process.env.SOURCE_COMMIT ?? null,
      workflowEventSha: process.env.GITHUB_SHA ?? null,
      historicalRunId: historical.workflow.runId,
      historicalSourceCommit: historical.workflow.commit,
      historicalSnapshot: historical.observedSnapshot,
    },
    parameters: {
      oracleStatePolicyId: params.oracleStatePolicyId,
      oracleStateTokenNameHex: ORACLE_TOKEN_NAME_HEX,
      oraclePublisherPkh: params.oraclePublisherPkh,
      poolAuthorityPolicyId: params.poolAuthorityPolicyId,
      poolAuthorityTokenNameHex: POOL_TOKEN_NAME_HEX,
    },
    artifactParity: artifacts,
    historicalRuntimeTopology: runtime,
    freshHaskellExportTopology: exported,
    historicalObserved: {
      prizeHash: observed.prize.scriptHash,
      prizeAddress: observed.prize.address,
      b1PrizePoolHash: observed.pool.scriptHash,
      b1PrizePoolAddress: observed.pool.address,
      poolUtxo: observed.pool.utxo,
      poolDatumPrizeHash: observed.poolDatum.ppPrizeHash,
    },
    checks: {
      historicalBaselineReproduced,
      ...historicalChecks,
      freshPrizeHashMatchesHistorical: candidate.prizeHash === observed.prize.scriptHash,
      freshPrizeAddressMatchesHistorical: candidate.prizeAddress === observed.prize.address,
      freshB1HashMatchesHistorical: candidate.b1PrizePoolHash === observed.pool.scriptHash,
      freshB1AddressMatchesHistorical: candidate.b1PrizePoolAddress === observed.pool.address,
      candidateMatchesHistoricalDeployment,
    },
    limitations: [
      'This comparison reuses a read-only Preprod snapshot acquired on 2026-12-26; it is historical evidence, not a fresh observation of current chain state.',
      'No transaction is built, signed, submitted, or deployed.',
      'This derives parameterized script identities; it does not prove a live Reveal, deployment approval, or whether the historical UTxO remains unspent today.',
      'Serialized script sizes are not complete Cardano transaction sizes and do not establish the 16,384-byte transaction limit.',
      'A changed script hash/address requires a separate deployment, MintPolicy, reference-script and Pool-UTxO migration review.',
    ],
  }

  await mkdir(OUTPUT_DIR, { recursive: true })
  const output = JSON.stringify(result, null, 2) + '\n'
  await writeFile(`${OUTPUT_DIR}/preprod-b1-generated-factory-candidate.json`, output)
  console.log(JSON.stringify({
    status: result.status,
    classification: result.classification,
    historicalBaselineReproduced,
    historicalPrizeHash: observed.prize.scriptHash,
    candidatePrizeHash: candidate.prizeHash,
    historicalPoolHash: observed.pool.scriptHash,
    candidatePoolHash: candidate.b1PrizePoolHash,
    historicalPoolAddress: observed.pool.address,
    candidatePoolAddress: candidate.b1PrizePoolAddress,
    candidateTicketPolicyId: candidate.ticketPolicyId,
    report: `${OUTPUT_DIR}/preprod-b1-generated-factory-candidate.json`,
  }, null, 2))
}

main().catch(error => {
  console.error('PREPROD GENERATED FACTORY CANDIDATE COMPARISON FAILED')
  console.error(error)
  process.exitCode = 1
})
