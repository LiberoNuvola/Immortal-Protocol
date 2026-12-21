import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import {
  extractProcessOption,
  resolveProcessArgumentPath,
  resolveCanonicalProcessPath,
  resolveListenerPid,
  validateNodeProcessProvenanceReport
} from './preSnapshotNodeProcessProvenance.mjs'

test('extracts separated and equals-form process options', () => {
  assert.equal(extractProcessOption(['ogmios', '--port', '1337'], '--port'), '1337')
  assert.equal(extractProcessOption(['ogmios', '--port=1338'], '--port'), '1338')
  assert.equal(extractProcessOption(['ogmios'], '--port'), null)
})

test('resolves relative process arguments against the process working directory', () => {
  assert.equal(
    resolveProcessArgumentPath('/var/lib/cardano-testnet', './socket/node1/sock'),
    '/var/lib/cardano-testnet/socket/node1/sock'
  )
  assert.equal(
    resolveProcessArgumentPath('/var/lib/cardano-testnet', '/run/cardano/node.sock'),
    '/run/cardano/node.sock'
  )
})

test('resolves process arguments through a symlinked directory to the canonical target', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'm1a-process-path-'))
  try {
    const targetDirectory = path.join(root, 'actual-socket-directory')
    const linkedDirectory = path.join(root, 'socket-alias')
    await mkdir(targetDirectory)
    await writeFile(path.join(targetDirectory, 'sock'), 'test socket placeholder')
    await symlink(targetDirectory, linkedDirectory, 'dir')

    assert.equal(
      await resolveCanonicalProcessPath(root, './socket-alias/sock'),
      path.join(targetDirectory, 'sock')
    )
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('resolves exactly one loopback listener process', () => {
  const output = [
    'State Recv-Q Send-Q Local Address:Port Peer Address:Port Process',
    'LISTEN 0 4096 127.0.0.1:1337 0.0.0.0:* users:(("ogmios",pid=1234,fd=5))'
  ].join('\n')
  assert.equal(resolveListenerPid(output, '127.0.0.1', 1337), 1234)
})

test('rejects missing, duplicate and unowned listeners', () => {
  assert.throws(
    () => resolveListenerPid('', '127.0.0.1', 1337),
    /NODE_PROVENANCE_LISTENER_CARDINALITY_INVALID/
  )
  const duplicate = [
    'LISTEN 0 4096 127.0.0.1:1337 0.0.0.0:* users:(("ogmios",pid=1234,fd=5))',
    'LISTEN 0 4096 127.0.0.1:1337 0.0.0.0:* users:(("other",pid=1235,fd=6))'
  ].join('\n')
  assert.throws(
    () => resolveListenerPid(duplicate, '127.0.0.1', 1337),
    /NODE_PROVENANCE_LISTENER_CARDINALITY_INVALID/
  )
  const noPid = 'LISTEN 0 4096 127.0.0.1:1337 0.0.0.0:* users:(("ogmios",fd=5))'
  assert.throws(
    () => resolveListenerPid(noPid, '127.0.0.1', 1337),
    /NODE_PROVENANCE_LISTENER_PID_UNAVAILABLE/
  )
})

test('accepts a process-bound report only while authority remains explicitly open', () => {
  const report = {
    schema: 'immortal-m1a-node-process-provenance-v1',
    status: 'PASS',
    code: 'NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED',
    network: { networkId: 'cardano-private-testnet-magic-4242', networkMagic: 4242 },
    ogmiosNodeConfig: { sha256: 'a'.repeat(64) },
    nodeProcessConfigs: [
      { replicaId: 'node-a', sha256: 'e'.repeat(64) },
      { replicaId: 'node-b', sha256: 'f'.repeat(64) }
    ],
    binaries: {
      cardanoNode: { sha256: 'b'.repeat(64) },
      ogmios: { sha256: 'c'.repeat(64) }
    },
    genesisFiles: [{ path: 'genesis/shelley.json', sha256: 'd'.repeat(64) }],
    replicas: [
      {
        id: 'node-a',
        node: { pid: 100, socketPath: '/private/node1/sock', configSha256: 'e'.repeat(64) },
        ogmios: { pid: 200, listenerPid: 200, host: '127.0.0.1', port: 1337 }
      },
      {
        id: 'node-b',
        node: { pid: 101, socketPath: '/private/node2/sock', configSha256: 'f'.repeat(64) },
        ogmios: { pid: 201, listenerPid: 201, host: '127.0.0.1', port: 1338 }
      }
    ],
    trustBoundary: {
      authority: 'NOT_ESTABLISHED',
      runnerHostIndependence: 'NOT_ESTABLISHED'
    }
  }
  const expected = {
    networkMagic: 4242,
    networkId: 'cardano-private-testnet-magic-4242',
    replicas: [
      { id: 'node-a', nodeSocketPath: '/private/node1/sock', ogmiosPort: 1337 },
      { id: 'node-b', nodeSocketPath: '/private/node2/sock', ogmiosPort: 1338 }
    ]
  }
  const summary = validateNodeProcessProvenanceReport(report, expected)
  assert.equal(summary.processBinding, 'VERIFIED_WITHIN_SAME_RUNNER_KERNEL')
  assert.equal(summary.authority, 'NOT_ESTABLISHED')
  assert.throws(() => validateNodeProcessProvenanceReport({
    ...report,
    trustBoundary: { authority: 'ESTABLISHED', runnerHostIndependence: 'NOT_ESTABLISHED' }
  }, expected), /NODE_PROVENANCE_TRUST_BOUNDARY_INVALID/)
})

test('rejects endpoint-to-socket or listener PID substitutions', () => {
  const report = {
    schema: 'immortal-m1a-node-process-provenance-v1',
    status: 'PASS',
    code: 'NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED',
    network: { networkId: 'cardano-private-testnet-magic-4242', networkMagic: 4242 },
    ogmiosNodeConfig: { sha256: 'a'.repeat(64) },
    nodeProcessConfigs: [
      { replicaId: 'node-a', sha256: 'e'.repeat(64) },
      { replicaId: 'node-b', sha256: 'f'.repeat(64) }
    ],
    binaries: { cardanoNode: { sha256: 'b'.repeat(64) }, ogmios: { sha256: 'c'.repeat(64) } },
    genesisFiles: [{ path: 'genesis.json', sha256: 'd'.repeat(64) }],
    replicas: [
      { id: 'node-a', node: { pid: 1, socketPath: '/node-a', configSha256: 'e'.repeat(64) }, ogmios: { pid: 11, listenerPid: 11, host: '127.0.0.1', port: 1337 } },
      { id: 'node-b', node: { pid: 2, socketPath: '/node-b', configSha256: 'f'.repeat(64) }, ogmios: { pid: 12, listenerPid: 99, host: '127.0.0.1', port: 1338 } }
    ],
    trustBoundary: { authority: 'NOT_ESTABLISHED', runnerHostIndependence: 'NOT_ESTABLISHED' }
  }
  const expected = {
    networkMagic: 4242,
    networkId: 'cardano-private-testnet-magic-4242',
    replicas: [
      { id: 'node-a', nodeSocketPath: '/node-a', ogmiosPort: 1337 },
      { id: 'node-b', nodeSocketPath: '/node-b', ogmiosPort: 1338 }
    ]
  }
  assert.throws(
    () => validateNodeProcessProvenanceReport(report, expected),
    /NODE_PROVENANCE_REPLICA_BINDING_MISMATCH:node-b/
  )
})

