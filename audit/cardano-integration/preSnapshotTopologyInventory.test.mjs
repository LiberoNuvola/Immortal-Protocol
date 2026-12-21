import test from 'node:test'
import assert from 'node:assert/strict'

import {
  classifyReciprocalPeerConnectivity,
  extractTopologyPeers,
  parseTcpEstablishedConnections
} from './preSnapshotTopologyInventory.mjs'

test('extracts P2P local roots, public roots and bootstrap peers without extra config fields', () => {
  const peers = extractTopologyPeers({
    localRoots: [{
      accessPoints: [{ address: '127.0.0.1', port: 3001 }],
      advertise: false,
      hotValency: 1
    }],
    publicRoots: [{
      accessPoints: [{ address: '127.0.0.1', port: 3002 }]
    }],
    bootstrapPeers: [{ address: '127.0.0.1', port: 3003 }]
  })
  assert.deepEqual(peers, [
    { groupType: 'localRoots', groupIndex: 0, address: '127.0.0.1', port: 3001 },
    { groupType: 'publicRoots', groupIndex: 0, address: '127.0.0.1', port: 3002 },
    { groupType: 'bootstrapPeers', groupIndex: 0, address: '127.0.0.1', port: 3003 }
  ])
})

test('extracts legacy Producer topology files', () => {
  assert.deepEqual(extractTopologyPeers({
    Producers: [{ addr: '127.0.0.1', port: 3004, valency: 1 }]
  }), [
    { groupType: 'Producers', groupIndex: 0, address: '127.0.0.1', port: 3004 }
  ])
})

test('rejects malformed peer endpoints and non-object topology', () => {
  assert.throws(() => extractTopologyPeers(null), /TOPOLOGY_INVENTORY_DOCUMENT_INVALID/)
  assert.throws(() => extractTopologyPeers({
    localRoots: [{ accessPoints: [{ address: '127.0.0.1', port: 0 }] }]
  }), /TOPOLOGY_INVENTORY_ACCESS_POINT_INVALID/)
  assert.throws(() => extractTopologyPeers({
    Producers: [{ addr: '', port: 3001 }]
  }), /TOPOLOGY_INVENTORY_LEGACY_PRODUCER_INVALID/)
})

test('captures only established TCP sockets owned by the requested node PID', () => {
  const ss = [
    'State Recv-Q Send-Q Local Address:Port Peer Address:Port Process',
    'ESTAB 0 0 127.0.0.1:3001 127.0.0.1:3002 users:(("cardano-node",pid=111,fd=5))',
    'ESTAB 0 0 127.0.0.1:3002 127.0.0.1:3001 users:(("cardano-node",pid=222,fd=6))',
    'LISTEN 0 4096 127.0.0.1:3001 0.0.0.0:* users:(("cardano-node",pid=111,fd=7))'
  ].join('\n')
  assert.deepEqual(parseTcpEstablishedConnections(ss, 111), [{
    localEndpoint: '127.0.0.1:3001',
    remoteEndpoint: '127.0.0.1:3002'
  }])
})

test('classifies only reciprocal declared peers with reciprocal established TCP connections', () => {
  const replicas = [
    {
      id: 'node-a',
      listenPort: 38233,
      peerDeclarations: [{ address: '127.0.0.1', port: 41045 }],
      establishedTcpConnections: [{
        localEndpoint: '127.0.0.1:38233',
        remoteEndpoint: '127.0.0.1:41045'
      }]
    },
    {
      id: 'node-b',
      listenPort: 41045,
      peerDeclarations: [{ address: '127.0.0.1', port: 38233 }],
      establishedTcpConnections: [{
        localEndpoint: '127.0.0.1:41045',
        remoteEndpoint: '127.0.0.1:38233'
      }]
    }
  ]
  const result = classifyReciprocalPeerConnectivity(replicas)
  assert.equal(result.directReciprocalPeerDeclarations, true)
  assert.equal(result.directReciprocalTcpConnections, true)
  assert.equal(result.distinctListeningPorts, true)

  replicas[1].establishedTcpConnections = []
  const partitioned = classifyReciprocalPeerConnectivity(replicas)
  assert.equal(partitioned.directReciprocalPeerDeclarations, true)
  assert.equal(partitioned.directReciprocalTcpConnections, false)
})

