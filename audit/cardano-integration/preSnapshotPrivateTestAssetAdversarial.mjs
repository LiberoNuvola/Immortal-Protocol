import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmod, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { decodeOgmiosAddress } from './ogmiosV7PreSnapshotAdapter.mjs'
import {
  parseFixtureTransactionId,
  sumFixtureAssetQuantity,
  validatePrivateTestFixtureConfig
} from './preSnapshotPrivateTestAssetFixture.mjs'

const PRIVATE_MAGIC = 4242
const OUTPUT_LOVELACE = 3_000_000n
const EXPECTED_TOTAL = 100n
const WORKFLOW_FORMAT = 'immortal-m1-b-private-ledger-adversarial-v1'

function fail(code, message = code) {
  throw Object.assign(new Error(message), { code })
}

function hashHex(value) {
  return createHash('sha256').update(Buffer.from(value, 'hex')).digest('hex')
}

export function inspectShelleyAddressBytes(addressHex) {
  if (typeof addressHex !== 'string' || addressHex.length % 2 !== 0 ||
      !/^[0-9a-f]+$/i.test(addressHex)) {
    fail('M1B_ADDRESS_HEX_INVALID')
  }
  const bytes = Buffer.from(addressHex, 'hex')
  if (bytes.length < 29 || bytes.length > 128) fail('M1B_ADDRESS_LENGTH_INVALID')
  const addressType = bytes[0] >>> 4
  if (addressType >= 4 && addressType <= 5) fail('M1B_POINTER_ADDRESS_NOT_IN_FIXTURE')
  if (addressType > 7) fail('M1B_NON_PAYMENT_ADDRESS_NOT_IN_FIXTURE')

  const hasStakeCredential = addressType <= 3
  if (hasStakeCredential && bytes.length < 57) fail('M1B_BASE_ADDRESS_TRUNCATED')
  return Object.freeze({
    addressType,
    paymentCredentialType: [1, 3, 5, 7].includes(addressType) ? 'script' : 'key',
    paymentCredentialHex: bytes.subarray(1, 29).toString('hex'),
    stakeCredentialType: hasStakeCredential
      ? ([2, 3].includes(addressType) ? 'script' : 'key')
      : null,
    stakeCredentialHex: hasStakeCredential
      ? bytes.subarray(29, 57).toString('hex')
      : null
  })
}

export function resolveM1BOutputProfile(addresses, policyId) {
  if (!addresses || !addresses.holderA || !addresses.holderB || !addresses.script ||
      !/^[0-9a-f]{56}$/.test(policyId ?? '')) {
    fail('M1B_ADDRESS_PROFILE_INPUT_INVALID')
  }
  const holderA = inspectShelleyAddressBytes(decodeOgmiosAddress(addresses.holderA))
  const holderB = inspectShelleyAddressBytes(decodeOgmiosAddress(addresses.holderB))
  const script = inspectShelleyAddressBytes(decodeOgmiosAddress(addresses.script))

  if (holderA.addressType !== 0 || holderB.addressType !== 0 ||
      holderA.stakeCredentialType !== 'key' || holderB.stakeCredentialType !== 'key') {
    fail('M1B_SHARED_STAKE_HOLDERS_MUST_BE_BASE_KEY_ADDRESSES')
  }
  if (holderA.stakeCredentialHex !== holderB.stakeCredentialHex) {
    fail('M1B_STAKE_CREDENTIALS_NOT_SHARED')
  }
  if (holderA.paymentCredentialHex === holderB.paymentCredentialHex) {
    fail('M1B_PAYMENT_CREDENTIALS_NOT_DISTINCT')
  }
  if (script.addressType !== 7 || script.paymentCredentialType !== 'script' ||
      script.paymentCredentialHex !== policyId) {
    fail('M1B_SCRIPT_PAYMENT_CREDENTIAL_MISMATCH')
  }
  return Object.freeze({
    sharedStakeCredentialHex: holderA.stakeCredentialHex,
    holderAPaymentCredentialHex: holderA.paymentCredentialHex,
    holderBPaymentCredentialHex: holderB.paymentCredentialHex,
    scriptPaymentCredentialHex: script.paymentCredentialHex
  })
}

function cli(config, args, label) {
  const result = spawnSync(config.cardanoCli, args, {
    encoding: 'utf8',
    env: {
      ...process.env,
      CARDANO_NODE_SOCKET_PATH: config.nodeSocketPath,
      CARDANO_NODE_NETWORK_ID: String(PRIVATE_MAGIC)
    },
    timeout: 180_000,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true
  })
  if (result.error) fail('M1B_CLI_EXEC_FAILED:' + label, result.error.message)
  if (result.status !== 0) {
    const details = String(result.stderr || result.stdout || '').trim().slice(-3000)
    fail('M1B_CLI_FAILED:' + label, details || ('exit status ' + result.status))
  }
  return String(result.stdout ?? '').trim()
}

async function readJson(filePath, code) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'))
  } catch (error) {
    fail(code, String(error.message ?? error))
  }
}

function getAssetQuantity(output, assetUnit) {
  const [policyId, assetName] = assetUnit.split('.')
  const value = output?.value
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value[assetUnit] ?? value[policyId]?.[assetName]
  if (raw === undefined) return null
  if (!(typeof raw === 'string' && /^(0|[1-9][0-9]*)$/.test(raw)) &&
      !(typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0)) {
    fail('M1B_ASSET_QUANTITY_INVALID')
  }
  return BigInt(raw)
}

function getLovelace(output) {
  const raw = output?.value?.lovelace
  if (typeof raw === 'string' && /^(0|[1-9][0-9]*)$/.test(raw)) return BigInt(raw)
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0) return BigInt(raw)
  return 0n
}

function matchingAssetRows(utxos, assetUnit) {
  return Object.entries(utxos).map(([reference, output]) => ({
    reference,
    quantity: getAssetQuantity(output, assetUnit),
    lovelace: getLovelace(output)
  })).filter(item => item.quantity !== null && item.quantity > 0n)
}

function queryAddressUtxos(config, address, label) {
  const result = cli(config, [
    'latest', 'query', 'utxo',
    '--address', address,
    '--cardano-mode',
    '--testnet-magic', String(PRIVATE_MAGIC)
  ], label)
  try {
    const parsed = JSON.parse(result)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      fail('M1B_QUERY_UTXO_SHAPE_INVALID:' + label)
    }
    return parsed
  } catch (error) {
    if (error.code) throw error
    fail('M1B_QUERY_UTXO_JSON_INVALID:' + label, error.message)
  }
}

function createKeyPair(config, folder, prefix, keyType) {
  const signingKey = join(folder, prefix + '.skey')
  const verificationKey = join(folder, prefix + '.vkey')
  const args = keyType === 'stake'
    ? ['latest', 'stake-address', 'key-gen',
        '--verification-key-file', verificationKey,
        '--signing-key-file', signingKey]
    : ['latest', 'address', 'key-gen', '--normal-key',
        '--verification-key-file', verificationKey,
        '--signing-key-file', signingKey]
  cli(config, args, 'generate-' + prefix + '-key-pair')
  return { signingKey, verificationKey }
}

function readAddressFile(filePath, label) {
  const result = cliAddressFileCache.get(filePath)
  if (result) return result
  throw new Error('M1B_ADDRESS_FILE_NOT_LOADED:' + label)
}
const cliAddressFileCache = new Map()

async function buildAddresses(config, folder, policyScript, policyId) {
  const stake = createKeyPair(config, folder, 'shared-stake', 'stake')
  const holderAKeys = createKeyPair(config, folder, 'holder-a-payment', 'payment')
  const holderBKeys = createKeyPair(config, folder, 'holder-b-payment', 'payment')

  const holderAFile = join(folder, 'holder-a.addr')
  const holderBFile = join(folder, 'holder-b.addr')
  const scriptFile = join(folder, 'script-holder.addr')

  const networkArgs = ['--testnet-magic', String(PRIVATE_MAGIC)]
  cli(config, [
    'latest', 'address', 'build',
    '--payment-verification-key-file', holderAKeys.verificationKey,
    '--stake-verification-key-file', stake.verificationKey,
    ...networkArgs,
    '--out-file', holderAFile
  ], 'build-holder-a-address')
  cli(config, [
    'latest', 'address', 'build',
    '--payment-verification-key-file', holderBKeys.verificationKey,
    '--stake-verification-key-file', stake.verificationKey,
    ...networkArgs,
    '--out-file', holderBFile
  ], 'build-holder-b-address')
  cli(config, [
    'latest', 'address', 'build',
    '--payment-script-file', policyScript,
    ...networkArgs,
    '--out-file', scriptFile
  ], 'build-script-holder-address')

  for (const [file, key] of [
    [holderAFile, 'holderA'],
    [holderBFile, 'holderB'],
    [scriptFile, 'script']
  ]) {
    const address = (await readFile(file, 'utf8')).trim()
    if (!address.startsWith('addr_test1')) fail('M1B_EXPECTED_PRIVATE_TEST_ADDRESS:' + key)
    cliAddressFileCache.set(file, address)
  }
  const addresses = {
    holderA: readAddressFile(holderAFile, 'holderA'),
    holderB: readAddressFile(holderBFile, 'holderB'),
    script: readAddressFile(scriptFile, 'script')
  }
  const credentials = resolveM1BOutputProfile(addresses, policyId)
  return { addresses, credentials }
}

async function waitForOutputDistribution(config, addresses, assetUnit) {
  const expected = [
    { role: 'source', address: addresses.source, total: '20', quantities: ['20'] },
    { role: 'holder-a', address: addresses.holderA, total: '35', quantities: ['15', '20'] },
    { role: 'holder-b', address: addresses.holderB, total: '35', quantities: ['35'] },
    { role: 'script', address: addresses.script, total: '10', quantities: ['10'] }
  ]
  for (let attempt = 0; attempt < 180; attempt += 1) {
    const observed = []
    let allMatch = true
    for (const item of expected) {
      const utxos = queryAddressUtxos(config, item.address, 'confirm-' + item.role)
      const rows = matchingAssetRows(utxos, assetUnit)
      const quantities = rows.map(row => row.quantity.toString()).sort()
      const total = sumFixtureAssetQuantity(utxos, assetUnit)
      const pass = total === item.total &&
        JSON.stringify(quantities) === JSON.stringify(item.quantities)
      if (!pass) allMatch = false
      observed.push({
        role: item.role,
        addressBytesSha256: hashHex(decodeOgmiosAddress(item.address)),
        utxoCount: rows.length,
        quantities,
        totalQuantity: total,
        pass
      })
    }
    if (allMatch) return observed
    await new Promise(resolvePromise => setTimeout(resolvePromise, 2000))
  }
  fail('M1B_LEDGER_TRANSFER_CONFIRMATION_TIMEOUT')
}

export async function runM1BAdversarialFixture(configValue) {
  const config = validatePrivateTestFixtureConfig(configValue)
  const socketStat = await stat(config.nodeSocketPath).catch(error =>
    fail('M1B_NODE_SOCKET_UNAVAILABLE', error.message)
  )
  if (!socketStat.isSocket()) fail('M1B_NODE1_SOCKET_REQUIRED')

  const manifest = await readJson(join(config.workDirectory, 'prepared.json'), 'M1B_PREPARED_MANIFEST_INVALID')
  const submitted = await readJson(join(config.workDirectory, 'submitted.json'), 'M1B_MINT_SUBMISSION_MARKER_INVALID')
  if (manifest.format !== 'immortal-m1-local-test-asset-v1' ||
      manifest.networkMagic !== PRIVATE_MAGIC ||
      manifest.tokenNameHex !== Buffer.from('M1TEST', 'ascii').toString('hex') ||
      submitted.status !== 'SUBMITTED_PRIVATE_TESTNET' ||
      submitted.networkMagic !== PRIVATE_MAGIC ||
      submitted.assetUnit !== manifest.assetUnit ||
      submitted.txId === undefined) {
    fail('M1B_MINT_FIXTURE_NOT_QUALIFIED')
  }
  const policyId = manifest.policyId
  const assetUnit = manifest.assetUnit
  if (!/^[0-9a-f]{56}$/.test(policyId) ||
      assetUnit !== policyId + '.' + manifest.tokenNameHex) {
    fail('M1B_ASSET_IDENTITY_INVALID')
  }

  const sourceAddress = (await readFile(config.walletAddressFile, 'utf8')).trim()
  if (!sourceAddress.startsWith('addr_test1')) fail('M1B_SOURCE_ADDRESS_INVALID')
  const sourceUtxos = queryAddressUtxos(config, sourceAddress, 'source-before-transfer')
  const sourceRows = matchingAssetRows(sourceUtxos, assetUnit)
  if (sumFixtureAssetQuantity(sourceUtxos, assetUnit) !== EXPECTED_TOTAL.toString() ||
      sourceRows.length !== 1 || sourceRows[0].quantity !== EXPECTED_TOTAL) {
    fail('M1B_SOURCE_HOLDER_EXPECTED_EXACT_SINGLE_100_UTXO')
  }

  const fundingCandidates = Object.entries(sourceUtxos).map(([reference, output]) => ({
    reference,
    lovelace: getLovelace(output),
    hasTargetAsset: getAssetQuantity(output, assetUnit) !== null
  })).filter(item => !item.hasTargetAsset && item.lovelace >= 15_000_000n)
    .sort((left, right) => left.lovelace > right.lovelace ? -1 : left.lovelace < right.lovelace ? 1 : 0)
  if (fundingCandidates.length === 0) fail('M1B_ADA_FUNDING_UTXO_NOT_AVAILABLE')

  const folder = join(config.workDirectory, 'm1-b-adversarial')
  await mkdir(folder, { recursive: false, mode: 0o700 })
  await chmod(folder, 0o700)
  const existing = await readdir(folder)
  if (existing.length !== 0) fail('M1B_WORKDIR_NOT_EMPTY')

  const policyScript = manifest.files?.policyScript
  if (typeof policyScript !== 'string' || resolve(policyScript) !== resolve(config.workDirectory, 'policy.json')) {
    fail('M1B_POLICY_SCRIPT_PATH_INVALID')
  }
  const { addresses, credentials } = await buildAddresses(config, folder, policyScript, policyId)
  addresses.source = sourceAddress

  const outputs = [
    { address: sourceAddress, quantity: '20' },
    { address: addresses.holderA, quantity: '20' },
    { address: addresses.holderA, quantity: '15' },
    { address: addresses.holderB, quantity: '35' },
    { address: addresses.script, quantity: '10' }
  ]
  const outputTotal = outputs.reduce((total, item) => total + BigInt(item.quantity), 0n)
  if (outputTotal !== EXPECTED_TOTAL) fail('M1B_PLANNED_OUTPUT_TOTAL_MISMATCH')

  const targetInput = sourceRows[0].reference
  const fundingInput = fundingCandidates[0].reference
  const bodyFile = join(folder, 'adversarial-transfer.body')
  const signedFile = join(folder, 'adversarial-transfer.signed')
  const markerFile = join(folder, 'submission-attempt.json')
  const outputArguments = outputs.flatMap(item => [
    '--tx-out',
    item.address + '+' + OUTPUT_LOVELACE.toString() + '+' + item.quantity + ' ' + assetUnit
  ])
  const attempt = {
    format: WORKFLOW_FORMAT,
    status: 'SUBMISSION_ATTEMPT_STARTED',
    networkMagic: PRIVATE_MAGIC,
    assetUnit,
    inputReferences: [targetInput, fundingInput],
    plannedOutputs: outputs.map((item, index) => ({ index, quantity: item.quantity, role: ['source','holder-a-split-1','holder-a-split-2','holder-b','script'][index] })),
    startedAt: new Date().toISOString()
  }
  await writeFile(markerFile, JSON.stringify(attempt, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
    flag: 'wx'
  })

  cli(config, [
    'latest', 'transaction', 'build',
    '--tx-in', targetInput,
    '--tx-in', fundingInput,
    ...outputArguments,
    '--change-address', sourceAddress,
    '--testnet-magic', String(PRIVATE_MAGIC),
    '--out-file', bodyFile
  ], 'build-adversarial-native-asset-transfer')

  cli(config, [
    'latest', 'transaction', 'sign',
    '--tx-body-file', bodyFile,
    '--signing-key-file', config.walletSigningKey,
    '--out-file', signedFile
  ], 'sign-adversarial-native-asset-transfer')

  const transferTxId = parseFixtureTransactionId(cli(config, [
    'latest', 'transaction', 'txid',
    '--tx-file', signedFile
  ], 'derive-adversarial-transfer-id'))

  await writeFile(markerFile, JSON.stringify({
    ...attempt,
    status: 'SIGNED_READY_TO_SUBMIT',
    txId: transferTxId
  }, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })

  cli(config, [
    'latest', 'transaction', 'submit',
    '--tx-file', signedFile,
    '--testnet-magic', String(PRIVATE_MAGIC)
  ], 'submit-adversarial-native-asset-transfer')

  const observed = await waitForOutputDistribution(config, addresses, assetUnit)
  const totalQuantity = observed.reduce((total, item) => total + BigInt(item.totalQuantity), 0n)
  if (totalQuantity !== EXPECTED_TOTAL) fail('M1B_LEDGER_ASSET_TOTAL_NOT_CONSERVED')

  const holderA = observed.find(item => item.role === 'holder-a')
  const holderB = observed.find(item => item.role === 'holder-b')
  const script = observed.find(item => item.role === 'script')
  if (!holderA || holderA.utxoCount !== 2 ||
      JSON.stringify(holderA.quantities) !== JSON.stringify(['15', '20']) ||
      !holderB || holderB.utxoCount !== 1 ||
      !script || script.utxoCount !== 1) {
    fail('M1B_LEDGER_SPLIT_OR_SCRIPT_OUTPUT_NOT_OBSERVED')
  }

  const report = {
    schema: 'immortal-m1-b-private-ledger-adversarial-v1',
    format: WORKFLOW_FORMAT,
    status: 'PASS',
    code: 'REAL_LEDGER_SPLIT_SHARED_STAKE_AND_SCRIPT_OUTPUTS_VERIFIED',
    networkMagic: PRIVATE_MAGIC,
    asset: { policyId, assetNameHex: manifest.tokenNameHex, assetUnit },
    transactions: {
      mintTxId: submitted.txId,
      transferTxId
    },
    expected: {
      totalQuantity: EXPECTED_TOTAL.toString(),
      outputCount: outputs.length,
      uniqueHolderAddressCount: 4
    },
    observed,
    addressProfile: {
      holderAAndBShareStakeCredential: credentials.sharedStakeCredentialHex,
      holderAPaymentCredential: credentials.holderAPaymentCredentialHex,
      holderBPaymentCredential: credentials.holderBPaymentCredentialHex,
      holderPaymentCredentialsDistinct:
        credentials.holderAPaymentCredentialHex !== credentials.holderBPaymentCredentialHex,
      scriptPaymentCredential: credentials.scriptPaymentCredentialHex,
      scriptPaymentCredentialEqualsPolicyId:
        credentials.scriptPaymentCredentialHex === policyId
    },
    checks: {
      sameAddressSplitIntoTwoUtxos: holderA.utxoCount === 2,
      separatePaymentCredentialsShareStakeCredential:
        credentials.sharedStakeCredentialHex.length === 56 &&
        credentials.holderAPaymentCredentialHex !== credentials.holderBPaymentCredentialHex,
      scriptControlledPaymentAddressObserved: script.utxoCount === 1,
      totalAssetQuantityConserved: totalQuantity === EXPECTED_TOTAL,
      allExpectedAddressesObserved: observed.length === 4
    },
    scope: {
      evidence: 'PRIVATE_DEVNET_LEDGER_TRANSACTION_AND_POST_SUBMISSION_UTXO_QUERY',
      noPreprodOrMainnetAccess: true,
      noProtocolOrOnchainRuleChanges: true,
      forkRollbackAndMithrilCertificate: 'NOT_COVERED_BY_THIS_FIXTURE'
    }
  }

  await writeFile(join(folder, 'report.json'), JSON.stringify(report, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600
  })
  return Object.freeze(report)
}


export function validateM1BBurnDistribution(observed) {
  if (!Array.isArray(observed) || observed.length !== 4) {
    fail('M1B_BURN_OBSERVATION_CARDINALITY_INVALID')
  }
  const expected = {
    source: { totalQuantity: '20', utxoCount: 1, quantities: ['20'] },
    'holder-a': { totalQuantity: '30', utxoCount: 2, quantities: ['10', '20'] },
    'holder-b': { totalQuantity: '35', utxoCount: 1, quantities: ['35'] },
    script: { totalQuantity: '10', utxoCount: 1, quantities: ['10'] }
  }
  const seen = new Set()
  let total = 0n
  for (const item of observed) {
    const target = expected[item?.role]
    if (!target || seen.has(item.role)) fail('M1B_BURN_ROLE_DUPLICATE_OR_UNKNOWN')
    seen.add(item.role)
    const quantities = Array.isArray(item.quantities)
      ? item.quantities.slice().sort((a, b) => BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0)
      : []
    if (item.totalQuantity !== target.totalQuantity ||
        item.utxoCount !== target.utxoCount ||
        JSON.stringify(quantities) !== JSON.stringify(target.quantities)) {
      fail('M1B_BURN_ADDRESS_DISTRIBUTION_MISMATCH:' + item.role)
    }
    total += BigInt(item.totalQuantity)
  }
  if (seen.size !== 4 || total !== 95n) fail('M1B_BURN_TOTAL_NOT_95')
  return Object.freeze({
    status: 'PASS',
    totalQuantity: total.toString(),
    totalBurned: '5',
    addressCount: 4,
    utxoCount: observed.reduce((sum, item) => sum + item.utxoCount, 0)
  })
}

async function observeM1BBurnDistribution(config, addresses, assetUnit) {
  const targets = [
    { role: 'source', address: addresses.source },
    { role: 'holder-a', address: addresses.holderA },
    { role: 'holder-b', address: addresses.holderB },
    { role: 'script', address: addresses.script }
  ]
  const nodeBPath = join(config.testnetRoot, 'socket', 'node2', 'sock')
  const nodeBSocket = await stat(nodeBPath).catch(error =>
    fail('M1B_BURN_NODE_B_SOCKET_UNAVAILABLE', error.message)
  )
  if (!nodeBSocket.isSocket()) fail('M1B_BURN_NODE_B_SOCKET_NOT_UNIX_SOCKET')
  const nodes = [
    { id: 'node-a', config },
    { id: 'node-b', config: Object.freeze({ ...config, nodeSocketPath: nodeBPath }) }
  ]

  for (let attempt = 0; attempt < 180; attempt += 1) {
    const all = []
    let allValid = true
    for (const node of nodes) {
      const observed = []
      for (const target of targets) {
        const utxos = queryAddressUtxos(node.config, target.address, 'burn-confirm-' + node.id + '-' + target.role)
        const rows = matchingAssetRows(utxos, assetUnit)
        observed.push({
          role: target.role,
          addressBytesSha256: hashHex(decodeOgmiosAddress(target.address)),
          utxoCount: rows.length,
          quantities: rows.map(row => row.quantity.toString())
            .sort((a, b) => BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0),
          totalQuantity: sumFixtureAssetQuantity(utxos, assetUnit)
        })
      }
      try {
        validateM1BBurnDistribution(observed)
      } catch (_) {
        allValid = false
      }
      all.push({ nodeId: node.id, observed })
    }
    if (allValid) {
      const canonical = item => JSON.stringify(item.observed.map(row => ({
        role: row.role,
        addressBytesSha256: row.addressBytesSha256,
        utxoCount: row.utxoCount,
        quantities: row.quantities,
        totalQuantity: row.totalQuantity
      })))
      if (canonical(all[0]) !== canonical(all[1])) {
        fail('M1B_BURN_NODE_DISTRIBUTIONS_DISAGREE')
      }
      return Object.freeze({
        nodeA: all[0],
        nodeB: all[1],
        summaryA: validateM1BBurnDistribution(all[0].observed),
        summaryB: validateM1BBurnDistribution(all[1].observed),
        nodesAgree: true
      })
    }
    await new Promise(resolvePromise => setTimeout(resolvePromise, 2000))
  }
  fail('M1B_BURN_TWO_NODE_CONFIRMATION_TIMEOUT')
}

export async function runM1BLiveBurn(configValue) {
  const config = validatePrivateTestFixtureConfig(configValue)
  const folder = join(config.workDirectory, 'm1-b-adversarial')
  const transferReport = await readJson(join(folder, 'report.json'), 'M1B_TRANSFER_REPORT_MISSING')
  if (transferReport.status !== 'PASS' ||
      transferReport.networkMagic !== PRIVATE_MAGIC ||
      transferReport.expected?.totalQuantity !== '100' ||
      transferReport.checks?.totalAssetQuantityConserved !== true) {
    fail('M1B_BURN_TRANSFER_BASELINE_NOT_QUALIFIED')
  }
  const manifest = await readJson(join(config.workDirectory, 'prepared.json'), 'M1B_BURN_MINT_MANIFEST_INVALID')
  const submitted = await readJson(join(config.workDirectory, 'submitted.json'), 'M1B_BURN_MINT_MARKER_INVALID')
  if (manifest.networkMagic !== PRIVATE_MAGIC ||
      submitted.status !== 'SUBMITTED_PRIVATE_TESTNET' ||
      submitted.assetUnit !== manifest.assetUnit) {
    fail('M1B_BURN_MINT_FIXTURE_NOT_QUALIFIED')
  }
  const policyId = manifest.policyId
  const assetUnit = manifest.assetUnit
  const sourceAddress = (await readFile(config.walletAddressFile, 'utf8')).trim()
  const holderA = (await readFile(join(folder, 'holder-a.addr'), 'utf8')).trim()
  if (!sourceAddress.startsWith('addr_test1') || !holderA.startsWith('addr_test1')) {
    fail('M1B_BURN_ADDRESS_FILES_INVALID')
  }

  const holderUtxos = queryAddressUtxos(config, holderA, 'burn-holder-a-before')
  const holderRows = matchingAssetRows(holderUtxos, assetUnit)
  const target = holderRows.find(item => item.quantity === 15n)
  if (!target || holderRows.length !== 2 ||
      sumFixtureAssetQuantity(holderUtxos, assetUnit) !== '35') {
    fail('M1B_BURN_HOLDER_A_EXPECTED_15_AND_20')
  }

  const sourceUtxos = queryAddressUtxos(config, sourceAddress, 'burn-source-funding')
  const funding = Object.entries(sourceUtxos).map(([reference, output]) => ({
    reference,
    lovelace: getLovelace(output),
    hasTargetAsset: getAssetQuantity(output, assetUnit) !== null
  })).filter(item => !item.hasTargetAsset && item.lovelace >= 5_000_000n)
    .sort((left, right) => left.lovelace > right.lovelace ? -1 : left.lovelace < right.lovelace ? 1 : 0)[0]
  if (!funding) fail('M1B_BURN_ADA_FUNDING_UTXO_NOT_AVAILABLE')

  const holderPaymentSigningKey = join(folder, 'holder-a-payment.skey')
  const policySigningKey = manifest.files?.policySigningKey
  const policyScript = manifest.files?.policyScript
  for (const [file, code] of [
    [holderPaymentSigningKey, 'M1B_BURN_HOLDER_PAYMENT_KEY_MISSING'],
    [policySigningKey, 'M1B_BURN_POLICY_SIGNING_KEY_MISSING'],
    [policyScript, 'M1B_BURN_POLICY_SCRIPT_MISSING']
  ]) {
    if (typeof file !== 'string' || !file.startsWith(config.workDirectory + '/')) fail(code)
    await stat(file).catch(error => fail(code, error.message))
  }

  const burnBody = join(folder, 'adversarial-burn.body')
  const burnSigned = join(folder, 'adversarial-burn.signed')
  const burnMarker = join(folder, 'burn-attempt.json')
  const attempt = {
    format: WORKFLOW_FORMAT,
    status: 'SUBMISSION_ATTEMPT_STARTED',
    networkMagic: PRIVATE_MAGIC,
    assetUnit,
    holderInput: target.reference,
    adaFundingInput: funding.reference,
    burnQuantity: '5',
    holderOutput: '10',
    startedAt: new Date().toISOString()
  }
  await writeFile(burnMarker, JSON.stringify(attempt, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600,
    flag: 'wx'
  })

  cli(config, [
    'latest', 'transaction', 'build',
    '--tx-in', target.reference,
    '--tx-in', funding.reference,
    '--tx-out', holderA + '+' + OUTPUT_LOVELACE.toString() + '+10 ' + assetUnit,
    '--mint', '-5 ' + assetUnit,
    '--mint-script-file', policyScript,
    '--change-address', sourceAddress,
    '--testnet-magic', String(PRIVATE_MAGIC),
    '--out-file', burnBody
  ], 'build-m1b-native-asset-burn')

  cli(config, [
    'latest', 'transaction', 'sign',
    '--tx-body-file', burnBody,
    '--signing-key-file', holderPaymentSigningKey,
    '--signing-key-file', config.walletSigningKey,
    '--signing-key-file', policySigningKey,
    '--out-file', burnSigned
  ], 'sign-m1b-native-asset-burn')

  const burnTxId = parseFixtureTransactionId(cli(config, [
    'latest', 'transaction', 'txid',
    '--tx-file', burnSigned
  ], 'derive-m1b-burn-transaction-id'))

  await writeFile(burnMarker, JSON.stringify({
    ...attempt,
    status: 'SIGNED_READY_TO_SUBMIT',
    txId: burnTxId
  }, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })

  cli(config, [
    'latest', 'transaction', 'submit',
    '--tx-file', burnSigned,
    '--testnet-magic', String(PRIVATE_MAGIC)
  ], 'submit-m1b-native-asset-burn')

  const addresses = {
    source: sourceAddress,
    holderA,
    holderB: (await readFile(join(folder, 'holder-b.addr'), 'utf8')).trim(),
    script: (await readFile(join(folder, 'script-holder.addr'), 'utf8')).trim()
  }
  const observations = await observeM1BBurnDistribution(config, addresses, assetUnit)
  const report = {
    schema: 'immortal-m1-b-private-ledger-burn-v1',
    status: 'PASS',
    code: 'REAL_LEDGER_NATIVE_ASSET_BURN_VERIFIED_ON_BOTH_NODES',
    networkMagic: PRIVATE_MAGIC,
    asset: { policyId, assetNameHex: manifest.tokenNameHex, assetUnit },
    transaction: {
      txId: burnTxId,
      holderInput: target.reference,
      fundingInput: funding.reference,
      burnedQuantity: '5',
      remainingHolderAQuantity: '30'
    },
    before: { totalQuantity: '100', holderAQuantity: '35' },
    after: { totalQuantity: '95', holderAQuantity: '30' },
    observations,
    checks: {
      negativeMintQuantityFive: true,
      nativePolicyScriptApplied: true,
      holderAndPolicyKeysBothSigned: true,
      bothCardanoNodesObserveExactRemainingDistribution: observations.nodesAgree,
      totalQuantityReducedFrom100To95:
        observations.summaryA.totalQuantity === '95' &&
        observations.summaryB.totalQuantity === '95',
      expectedHolderBalancesAndUtxoCounts: true
    },
    scope: {
      evidence: 'PRIVATE_DEVNET_LIVE_BURN_TRANSACTION_AND_POST_SUBMISSION_UTXO_QUERY',
      fixedM1ASnapshotWasCapturedBeforeBurn: true,
      noPreprodOrMainnetAccess: true,
      noProtocolOrOnchainRuleChanges: true,
      forkRollbackAndMithrilCertificate: 'NOT_COVERED'
    }
  }
  await writeFile(join(folder, 'burn-report.json'), JSON.stringify(report, null, 2) + '\n', {
    encoding: 'utf8',
    mode: 0o600
  })
  return Object.freeze(report)
}

async function main() {
  const configPath = process.argv[2]
  const mode = process.argv[3] ?? 'transfer'
  if (!configPath) fail('USAGE: node preSnapshotPrivateTestAssetAdversarial.mjs <fixture-config.json> [transfer|burn]')
  if (mode !== 'transfer' && mode !== 'burn') fail('M1B_MODE_INVALID')
  const config = JSON.parse(await readFile(configPath, 'utf8'))
  const report = mode === 'burn'
    ? await runM1BLiveBurn(config)
    : await runM1BAdversarialFixture(config)
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main().catch(error => {
    process.stdout.write(JSON.stringify({
      schema: 'immortal-m1-b-private-ledger-adversarial-v1',
      status: 'FAIL',
      code: error.code ?? 'M1B_ADVERSARIAL_FIXTURE_ERROR',
      message: String(error.message ?? error).slice(0, 4000)
    }, null, 2) + '\n')
    process.exitCode = 1
  })
}
