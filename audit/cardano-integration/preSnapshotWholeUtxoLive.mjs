import { createRequire } from 'node:module'
import { isAbsolute } from 'node:path'
import { readFile } from 'node:fs/promises'
import WebSocket from 'ws'

import { createOgmiosLedgerStateSession } from './ogmios-ledger-state-session.mjs'
import { bootstrapPreSnapshotFromWholeUtxo } from './preSnapshotWholeUtxoBootstrap.mjs'
import { comparePreSnapshotReplicaStates } from './preSnapshotReplicaConformance.mjs'
import { comparePreSnapshotKupoEndpoint } from './preSnapshotKupoHttp.mjs'
import { validateNodeProcessProvenanceReport } from './preSnapshotNodeProcessProvenance.mjs'

const require = createRequire(import.meta.url)
const JSONBig = require('@cardanosolutions/json-bigint')({ useNativeBigInt: true })
const RPC_TIMEOUT_MS = 300000
const MAX_PAYLOAD_BYTES = 128 * 1024 * 1024

function fail(code, message = code) {
  throw Object.assign(new Error(message), { code })
}

function requireObject(value, field) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    fail('WHOLE_UTXO_LIVE_INVALID_OBJECT:' + field)
  }
  return value
}

function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail('WHOLE_UTXO_LIVE_INVALID_STRING:' + field)
  }
  return value
}

function requireLoopbackUrl(value, protocols, field) {
  let url
  try {
    url = new URL(requireString(value, field))
  } catch (_) {
    fail('WHOLE_UTXO_LIVE_URL_INVALID:' + field)
  }
  const host = url.hostname.toLowerCase()
  const loopback = host === 'localhost' || host === '127.0.0.1' ||
    host === '::1' || host === '[::1]'
  if (!loopback || !protocols.includes(url.protocol) || !url.port ||
      url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    fail('WHOLE_UTXO_LIVE_ENDPOINT_MUST_BE_LOOPBACK:' + field)
  }
  return url.origin
}

function validateConfig(config) {
  requireObject(config, 'config')
  const networkId = requireString(config.networkId, 'networkId')
  if (!Number.isSafeInteger(config.networkMagic) || config.networkMagic < 1 ||
      networkId !== 'cardano-private-testnet-magic-' + config.networkMagic) {
    fail('WHOLE_UTXO_LIVE_NETWORK_IDENTITY_INVALID')
  }
  const sourceProvenancePath = requireString(config.sourceProvenancePath, 'sourceProvenancePath')
  if (!isAbsolute(sourceProvenancePath)) fail('WHOLE_UTXO_LIVE_PROVENANCE_PATH_NOT_ABSOLUTE')
  const asset = requireObject(config.asset, 'asset')
  const chainSyncPoint = requireObject(config.chainSyncPoint, 'chainSyncPoint')
  if (!Number.isSafeInteger(chainSyncPoint.slot) || chainSyncPoint.slot < 0 ||
      !Number.isSafeInteger(chainSyncPoint.blockNo) || chainSyncPoint.blockNo < 0 ||
      typeof chainSyncPoint.hash !== 'string' ||
      !/^[0-9a-f]{64}$/.test(chainSyncPoint.hash) ||
      chainSyncPoint.source !== 'ogmios-v7-block-header') {
    fail('WHOLE_UTXO_LIVE_CHAIN_POINT_NOT_CHAIN_SYNC_QUALIFIED')
  }
  if (!/^[0-9a-f]{56}$/.test(asset.policyIdHex) ||
      typeof asset.assetNameHex !== 'string' ||
      !/^(?:[0-9a-f]{2}){0,32}$/.test(asset.assetNameHex)) {
    fail('WHOLE_UTXO_LIVE_ASSET_INVALID')
  }
  if (!Array.isArray(config.replicas) || config.replicas.length !== 2) {
    fail('WHOLE_UTXO_LIVE_REQUIRES_TWO_REPLICAS')
  }
  const replicas = config.replicas.map((candidate, index) => {
    const replica = requireObject(candidate, 'replicas[' + index + ']')
    const id = requireString(replica.id, 'replicas[' + index + '].id')
    const url = requireLoopbackUrl(replica.url, ['ws:'], 'replicas[' + index + '].url')
    const nodeSocketPath = requireString(replica.nodeSocketPath, 'replicas[' + index + '].nodeSocketPath')
    const ogmiosPort = replica.ogmiosPort
    if (!isAbsolute(nodeSocketPath) || !Number.isSafeInteger(ogmiosPort) ||
        ogmiosPort < 1 || Number(url.split(':').at(-1)) !== ogmiosPort) {
      fail('WHOLE_UTXO_LIVE_REPLICA_PROCESS_BINDING_CONFIG_INVALID:' + id)
    }
    return Object.freeze({
      id,
      nodeSocketPath,
      ogmiosPort,
      url,
      kupoBaseUrl: requireLoopbackUrl(
        replica.kupoBaseUrl,
        ['http:'],
        'replicas[' + index + '].kupoBaseUrl'
      )
    })
  })
  if (replicas[0].id === replicas[1].id ||
      replicas[0].url === replicas[1].url ||
      replicas[0].kupoBaseUrl === replicas[1].kupoBaseUrl) {
    fail('WHOLE_UTXO_LIVE_REPLICA_ENDPOINTS_NOT_DISTINCT')
  }
  return Object.freeze({
    networkId,
    networkMagic: config.networkMagic,
    sourceProvenancePath,
    asset: Object.freeze({
      policyIdHex: asset.policyIdHex,
      assetNameHex: asset.assetNameHex
    }),
    chainSyncPoint: Object.freeze({
      slot: chainSyncPoint.slot,
      blockNo: chainSyncPoint.blockNo,
      hash: chainSyncPoint.hash,
      source: chainSyncPoint.source
    }),
    replicas: Object.freeze(replicas)
  })
}

async function createOgmiosRpcClient(url, label) {
  const socket = new WebSocket(url, { maxPayload: MAX_PAYLOAD_BYTES })
  const pending = new Map()
  let sequence = 0

  const rejectPending = error => {
    for (const [id, waiter] of pending) {
      clearTimeout(waiter.timer)
      waiter.reject(error)
      pending.delete(id)
    }
  }

  socket.on('message', raw => {
    let response
    try {
      response = JSONBig.parse(raw.toString('utf8'))
    } catch (error) {
      rejectPending(new Error('WHOLE_UTXO_LIVE_JSON_DECODE_FAILED:' + label + ':' + error.message))
      return
    }
    if (!response || response.id === undefined || response.id === null) return
    const id = String(response.id)
    const waiter = pending.get(id)
    if (!waiter) return
    pending.delete(id)
    clearTimeout(waiter.timer)
    if (response.error !== undefined) {
      const message = response.error && typeof response.error.message === 'string'
        ? response.error.message
        : String(response.error)
      waiter.reject(new Error('WHOLE_UTXO_LIVE_RPC_ERROR:' + label + ':' +
        waiter.method + ':' + message))
      return
    }
    if (!Object.prototype.hasOwnProperty.call(response, 'result')) {
      waiter.reject(new Error('WHOLE_UTXO_LIVE_RPC_RESULT_MISSING:' + label + ':' + waiter.method))
      return
    }
    waiter.resolve(response.result)
  })

  socket.on('close', (code, reason) => {
    rejectPending(new Error('WHOLE_UTXO_LIVE_WEBSOCKET_CLOSED:' + label + ':' +
      code + ':' + Buffer.from(reason ?? '').toString('utf8')))
  })
  socket.on('error', error => rejectPending(error))

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.terminate()
      reject(new Error('WHOLE_UTXO_LIVE_WEBSOCKET_OPEN_TIMEOUT:' + label))
    }, 30000)
    socket.once('open', () => {
      clearTimeout(timer)
      resolve()
    })
    socket.once('error', error => {
      clearTimeout(timer)
      reject(error)
    })
  })

  return Object.freeze({
    request(method, params = {}) {
      if (socket.readyState !== WebSocket.OPEN) {
        return Promise.reject(new Error('WHOLE_UTXO_LIVE_WEBSOCKET_NOT_OPEN:' + label))
      }
      const id = 'whole-utxo-' + label + '-' + (++sequence)
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error('WHOLE_UTXO_LIVE_RPC_TIMEOUT:' + label + ':' + method))
        }, RPC_TIMEOUT_MS)
        pending.set(id, { resolve, reject, timer, method })
        const payload = JSON.stringify({
          jsonrpc: '2.0',
          method,
          params,
          id
        })
        try {
          socket.send(payload, error => {
            if (!error) return
            const waiter = pending.get(id)
            if (!waiter) return
            pending.delete(id)
            clearTimeout(waiter.timer)
            waiter.reject(error)
          })
        } catch (error) {
          pending.delete(id)
          clearTimeout(timer)
          reject(error)
        }
      })
    },
    async close() {
      if (socket.readyState === WebSocket.CLOSED) return
      await new Promise(resolve => {
        const timer = setTimeout(() => {
          socket.terminate()
          resolve()
        }, 5000)
        socket.once('close', () => {
          clearTimeout(timer)
          resolve()
        })
        try {
          socket.close()
        } catch (_) {
          clearTimeout(timer)
          socket.terminate()
          resolve()
        }
      })
    }
  })
}

async function runReplica(replica, config) {
  const rpc = await createOgmiosRpcClient(replica.url, replica.id)
  const session = createOgmiosLedgerStateSession({
    rpc: (method, params) => rpc.request(method, params),
    maxAcquireAttempts: 1
  })

  let result = null
  let operationError = null
  let releaseError = null
  let closeError = null

  try {
    await session.acquire({
      slot: config.chainSyncPoint.slot,
      hash: config.chainSyncPoint.hash
    })
    const bootstrap = await bootstrapPreSnapshotFromWholeUtxo({
      ledgerSession: session,
      chainSyncPoint: config.chainSyncPoint,
      networkId: config.networkId,
      asset: config.asset
    })
    result = Object.freeze({
      id: replica.id,
      endpoint: replica.url,
      manifest: bootstrap.manifest,
      index: bootstrap.index
    })
  } catch (error) {
    operationError = error
  }

  if (session.isAcquired && !session.isReleased) {
    try {
      await session.release()
    } catch (error) {
      releaseError = error
    }
  }
  try {
    await rpc.close()
  } catch (error) {
    closeError = error
  }

  if (operationError && (releaseError || closeError)) {
    throw new AggregateError(
      [operationError, releaseError, closeError].filter(Boolean),
      'WHOLE_UTXO_LIVE_OPERATION_AND_CLEANUP_FAILED:' + replica.id
    )
  }
  if (operationError) throw operationError
  if (releaseError) throw releaseError
  if (closeError) throw closeError
  return result
}

export async function runWholeUtxoLiveQualification(configValue, sourceProvenanceValue) {
  const config = validateConfig(configValue)
  const sourceProvenance = validateNodeProcessProvenanceReport(sourceProvenanceValue, {
    networkMagic: config.networkMagic,
    networkId: config.networkId,
    replicas: config.replicas.map(replica => ({
      id: replica.id,
      nodeSocketPath: replica.nodeSocketPath,
      ogmiosPort: replica.ogmiosPort
    }))
  })
  const replicas = []
  for (const replica of config.replicas) {
    replicas.push(await runReplica(replica, config))
  }

  const [replicaA, replicaB] = replicas
  const replicaComparison = comparePreSnapshotReplicaStates({
    replicaA: { id: replicaA.id, state: replicaA.index },
    replicaB: { id: replicaB.id, state: replicaB.index },
    expectedNetworkId: config.networkId,
    expectedAsset: config.asset,
    expectedPoint: config.chainSyncPoint
  })

  const [kupoA, kupoB] = await Promise.all([
    comparePreSnapshotKupoEndpoint({
      state: replicaA.index,
      baseUrl: config.replicas[0].kupoBaseUrl,
      expectedNetworkId: config.networkId,
      expectedAsset: config.asset,
      expectedPoint: config.chainSyncPoint
    }),
    comparePreSnapshotKupoEndpoint({
      state: replicaB.index,
      baseUrl: config.replicas[1].kupoBaseUrl,
      expectedNetworkId: config.networkId,
      expectedAsset: config.asset,
      expectedPoint: config.chainSyncPoint
    })
  ])

  const wholeUtxoCountEqual =
    replicaA.manifest.wholeUtxoCount === replicaB.manifest.wholeUtxoCount
  const wholeUtxoResponseDigestEqual =
    replicaA.manifest.responseDigest.hex === replicaB.manifest.responseDigest.hex
  const matchingRowsEqual =
    replicaA.manifest.matchingRowsDigest.hex === replicaB.manifest.matchingRowsDigest.hex
  const hasNonZeroTargetAsset =
    BigInt(replicaA.manifest.totalQuantity) >= 100n &&
    BigInt(replicaB.manifest.totalQuantity) >= 100n &&
    replicaA.manifest.matchingUtxoCount > 0 &&
    replicaB.manifest.matchingUtxoCount > 0
  const kupoPass =
    kupoA.status === 'PASS' && kupoA.code === 'KUPO_SNAPSHOT_EXACT_MATCH' &&
    kupoB.status === 'PASS' && kupoB.code === 'KUPO_SNAPSHOT_EXACT_MATCH'
  const pass =
    replicaComparison.status === 'PASS' &&
    replicaComparison.code === 'REPLICA_SNAPSHOT_EXACT_MATCH' &&
    wholeUtxoCountEqual &&
    wholeUtxoResponseDigestEqual &&
    matchingRowsEqual &&
    hasNonZeroTargetAsset &&
    kupoPass

  return Object.freeze({
    schema: 'immortal-m1a-whole-utxo-live-v1',
    status: pass ? 'PASS' : 'FAIL',
    code: pass
      ? 'WHOLE_UTXO_DUAL_NODE_AND_KUPO_EXACT_MATCH'
      : 'WHOLE_UTXO_CROSS_SOURCE_PARITY_FAILED',
    networkId: config.networkId,
    chainSyncPoint: config.chainSyncPoint,
    request: {
      method: 'queryLedgerState/utxo',
      params: {},
      acquisition: 'EXPLICIT_FIXED_CHAIN_SYNC_POINT',
      responseArrayRequired: true
    },
    replicas: replicas.map(replica => ({
      id: replica.id,
      endpoint: replica.endpoint,
      manifest: replica.manifest
    })),
    comparisons: {
      wholeUtxoCountEqual,
      wholeUtxoResponseDigestEqual,
      matchingRowsEqual,
      nonZeroTargetAssetAtLeast100: hasNonZeroTargetAsset,
      replicaComparison,
      kupoA,
      kupoB
    },
    sourceProvenance,
    trustBoundary: {
      endpointIdentity: 'PROCESS_TO_SOCKET_BINDING_VERIFIED_WITHIN_RUNNER',
      rawWireBytesAvailable: false,
      authority: 'NOT_ESTABLISHED',
      runnerHostIndependence: 'NOT_ESTABLISHED',
      qualification: 'PRIVATE_DEVNET_DUAL_NODE_DUAL_KUPO_AND_PROCESS_PROVENANCE_ONLY',
      productionCompletenessClaim: false
    }
  })
}

async function main() {
  const configPath = process.argv[2]
  if (!configPath) fail('USAGE: node preSnapshotWholeUtxoLive.mjs <config.json>')
  const config = JSONBig.parse(await readFile(configPath, 'utf8'))
  const sourceProvenance = JSONBig.parse(await readFile(config.sourceProvenancePath, 'utf8'))
  const report = await runWholeUtxoLiveQualification(config, sourceProvenance)
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  if (report.status !== 'PASS') process.exitCode = 1
}

main().catch(error => {
  process.stdout.write(JSON.stringify({
    schema: 'immortal-m1a-whole-utxo-live-v1',
    status: 'FAIL',
    code: error.code ?? 'WHOLE_UTXO_LIVE_ERROR',
    message: error.message
  }, null, 2) + '\n')
  process.exitCode = 1
})
