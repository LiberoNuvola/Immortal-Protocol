import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { readFile, realpath } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function fail(code, message = code) {
  throw Object.assign(new Error(message), { code })
}

function extractOption(argv, option) {
  const index = argv.indexOf(option)
  if (index >= 0) return argv[index + 1] ?? null
  const prefix = option + '='
  const item = argv.find(value => typeof value === 'string' && value.startsWith(prefix))
  return item === undefined ? null : item.slice(prefix.length)
}

export function extractTopologyPeers(topologyValue) {
  if (!topologyValue || typeof topologyValue !== 'object' || Array.isArray(topologyValue)) {
    fail('TOPOLOGY_INVENTORY_DOCUMENT_INVALID')
  }
  const peers = []
  const addPoints = (collection, groupType) => {
    if (!Array.isArray(collection)) return
    for (let groupIndex = 0; groupIndex < collection.length; groupIndex += 1) {
      const group = collection[groupIndex]
      const points = Array.isArray(group?.accessPoints) ? group.accessPoints : []
      for (const point of points) {
        if (typeof point?.address !== 'string' || point.address.trim() === '' ||
            !Number.isSafeInteger(point?.port) || point.port < 1 || point.port > 65535) {
          fail('TOPOLOGY_INVENTORY_ACCESS_POINT_INVALID')
        }
        peers.push({
          groupType,
          groupIndex,
          address: point.address,
          port: point.port
        })
      }
    }
  }

  addPoints(topologyValue.localRoots, 'localRoots')
  addPoints(topologyValue.publicRoots, 'publicRoots')
  if (Array.isArray(topologyValue.bootstrapPeers)) {
    topologyValue.bootstrapPeers.forEach((point, index) => {
      if (typeof point?.address !== 'string' || point.address.trim() === '' ||
          !Number.isSafeInteger(point?.port) || point.port < 1 || point.port > 65535) {
        fail('TOPOLOGY_INVENTORY_BOOTSTRAP_PEER_INVALID')
      }
      peers.push({
        groupType: 'bootstrapPeers',
        groupIndex: index,
        address: point.address,
        port: point.port
      })
    })
  }
  if (Array.isArray(topologyValue.Producers)) {
    topologyValue.Producers.forEach((point, index) => {
      if (typeof point?.addr !== 'string' || point.addr.trim() === '' ||
          !Number.isSafeInteger(point?.port) || point.port < 1 || point.port > 65535) {
        fail('TOPOLOGY_INVENTORY_LEGACY_PRODUCER_INVALID')
      }
      peers.push({
        groupType: 'Producers',
        groupIndex: index,
        address: point.addr,
        port: point.port
      })
    })
  }
  return peers
}

export function classifyReciprocalPeerConnectivity(replicas) {
  if (!Array.isArray(replicas) || replicas.length !== 2) {
    fail('TOPOLOGY_INVENTORY_REQUIRES_TWO_REPLICAS')
  }
  const [left, right] = replicas
  function peerDeclared(source, target) {
    return source.peerDeclarations.some(peer =>
      peer.address === '127.0.0.1' && peer.port === target.listenPort
    )
  }
  function tcpObserved(source, target) {
    return source.establishedTcpConnections.some(connection =>
      connection.remoteEndpoint === '127.0.0.1:' + target.listenPort
    )
  }
  const leftDeclaresRight = peerDeclared(left, right)
  const rightDeclaresLeft = peerDeclared(right, left)
  const leftConnectsRight = tcpObserved(left, right)
  const rightConnectsLeft = tcpObserved(right, left)
  return Object.freeze({
    distinctListeningPorts: Number.isSafeInteger(left.listenPort) &&
      Number.isSafeInteger(right.listenPort) && left.listenPort !== right.listenPort,
    leftDeclaresRight,
    rightDeclaresLeft,
    leftConnectsRight,
    rightConnectsLeft,
    directReciprocalPeerDeclarations: leftDeclaresRight && rightDeclaresLeft,
    directReciprocalTcpConnections: leftConnectsRight && rightConnectsLeft
  })
}

function probeCommand(executable, args) {
  const result = spawnSync(executable, args, {
    encoding: 'utf8',
    timeout: 5000,
    windowsHide: true
  })
  return {
    available: !result.error,
    exitCode: Number.isInteger(result.status) ? result.status : null
  }
}

export function probePartitionCapabilities() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : null
  const sudoNoPassword = probeCommand('sudo', ['-n', 'true'])
  const useSudo = uid !== 0 && sudoNoPassword.available && sudoNoPassword.exitCode === 0
  const prefix = useSudo ? ['-n'] : []
  const firewallPrefix = useSudo ? ['-n', 'iptables'] : []
  const nftPrefix = useSudo ? ['-n', 'nft'] : []
  const iptablesCommand = useSudo
    ? probeCommand('sudo', [...firewallPrefix, '-S'])
    : probeCommand('iptables', ['-S'])
  const nftCommand = useSudo
    ? probeCommand('sudo', [...nftPrefix, 'list', 'ruleset'])
    : probeCommand('nft', ['list', 'ruleset'])
  const namespaceCommand = useSudo
    ? probeCommand('sudo', [...prefix, 'unshare', '-n', 'true'])
    : probeCommand('unshare', ['-n', 'true'])
  return Object.freeze({
    effectiveUid: uid,
    nonInteractiveSudoAvailable: useSudo,
    iptablesRulesReadable: iptablesCommand.available && iptablesCommand.exitCode === 0,
    nftRulesReadable: nftCommand.available && nftCommand.exitCode === 0,
    networkNamespaceCreationAvailable: namespaceCommand.available &&
      namespaceCommand.exitCode === 0,
    mutationApplied: false,
    mutationCapability: 'NOT_TESTED_NO_FIREWALL_RULES_CHANGED'
  })
}

export function parseTcpEstablishedConnections(ssOutput, pid) {
  const rows = []
  for (const line of String(ssOutput).split(/\r?\n/)) {
    if (!/^ESTAB\s/.test(line)) continue
    const pids = [...line.matchAll(/\bpid=(\d+)\b/g)].map(match => Number(match[1]))
    if (!pids.includes(pid)) continue
    const columns = line.trim().split(/\s+/)
    if (columns.length < 5) continue
    rows.push({
      localEndpoint: columns[3],
      remoteEndpoint: columns[4]
    })
  }
  return rows.sort((a, b) =>
    a.remoteEndpoint.localeCompare(b.remoteEndpoint) ||
    a.localEndpoint.localeCompare(b.localEndpoint)
  )
}

async function inspectReplica(replica, networkRoot, ssOutput) {
  const pid = replica?.node?.pid
  const id = replica?.id
  if (typeof id !== 'string' || !Number.isSafeInteger(pid) || pid < 1) {
    fail('TOPOLOGY_INVENTORY_REPLICA_PROCESS_INVALID')
  }
  const procRoot = '/proc/' + pid
  const argv = (await readFile(path.join(procRoot, 'cmdline')))
    .toString('utf8').split('\0').filter(Boolean)
  const cwd = await realpath(path.join(procRoot, 'cwd'))
  const topologyArg = extractOption(argv, '--topology') ??
    extractOption(argv, '--topology-file')
  const listenPortRaw = extractOption(argv, '--port')
  const listenPort = listenPortRaw && /^\d+$/.test(listenPortRaw)
    ? Number(listenPortRaw)
    : null
  const connections = parseTcpEstablishedConnections(ssOutput, pid)
  if (!topologyArg) {
    return {
      id,
      nodePid: pid,
      cwd,
      listenPort,
      topologyStatus: 'TOPOLOGY_ARGUMENT_NOT_FOUND',
      peerDeclarations: [],
      establishedTcpConnections: connections
    }
  }
  const candidate = path.isAbsolute(topologyArg)
    ? topologyArg
    : path.resolve(cwd, topologyArg)
  let topologyPath
  try {
    topologyPath = await realpath(candidate)
  } catch (error) {
    return {
      id,
      nodePid: pid,
      cwd,
      listenPort,
      topologyStatus: 'TOPOLOGY_FILE_NOT_FOUND',
      topologyArgument: topologyArg,
      error: String(error.message ?? error).slice(0, 1000),
      peerDeclarations: [],
      establishedTcpConnections: connections
    }
  }
  if (!topologyPath.startsWith(networkRoot + path.sep)) {
    fail('TOPOLOGY_INVENTORY_PATH_OUTSIDE_PRIVATE_NETWORK:' + id)
  }
  const bytes = await readFile(topologyPath)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  try {
    const topology = JSON.parse(bytes.toString('utf8'))
    const peerDeclarations = extractTopologyPeers(topology)
    return {
      id,
      nodePid: pid,
      cwd,
      listenPort,
      topologyStatus: 'PARSED',
      topologyPath: path.relative(networkRoot, topologyPath).split(path.sep).join('/'),
      topologySha256: sha256,
      topologyFormat: Array.isArray(topology.localRoots) || Array.isArray(topology.publicRoots)
        ? 'P2P_ROOTS'
        : Array.isArray(topology.Producers) ? 'LEGACY_PRODUCERS' : 'UNKNOWN_JSON',
      peerDeclarations,
      establishedTcpConnections: connections
    }
  } catch (error) {
    return {
      id,
      nodePid: pid,
      cwd,
      listenPort,
      topologyStatus: 'JSON_PARSE_OR_SCHEMA_ERROR',
      topologyPath: path.relative(networkRoot, topologyPath).split(path.sep).join('/'),
      topologySha256: sha256,
      error: String(error.message ?? error).slice(0, 1000),
      peerDeclarations: [],
      establishedTcpConnections: connections
    }
  }
}

export async function collectTopologyInventory(provenance, networkRootValue, {
  ssOutput = null
} = {}) {
  if (!provenance || provenance.status !== 'PASS' ||
      provenance.code !== 'NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED' ||
      !Array.isArray(provenance.replicas) || provenance.replicas.length !== 2) {
    fail('TOPOLOGY_INVENTORY_PROVENANCE_NOT_QUALIFIED')
  }
  const networkRoot = await realpath(networkRootValue)
  const connections = ssOutput === null
    ? execFileSync('ss', ['-tnp'], { encoding: 'utf8' })
    : String(ssOutput)
  const replicas = await Promise.all(provenance.replicas.map(replica =>
    inspectReplica(replica, networkRoot, connections)
  ))
  const statuses = replicas.map(item => item.topologyStatus)
  const parsedCount = statuses.filter(status => status === 'PARSED').length
  const topologyFilesDistinct = replicas
    .filter(item => item.topologyPath)
    .map(item => item.topologyPath)
  const connectivity = classifyReciprocalPeerConnectivity(replicas)
  const partitionCapabilities = probePartitionCapabilities()
  return Object.freeze({
    schema: 'immortal-m1-cardano-topology-inventory-v1',
    status: 'PASS',
    code: 'NODE_TOPOLOGY_AND_ESTABLISHED_CONNECTIONS_CAPTURED',
    networkMagic: provenance.network.networkMagic,
    topologyDiscovery: parsedCount === 2 ? 'TWO_REPLICA_TOPOLOGIES_PARSED'
      : parsedCount === 1 ? 'ONE_REPLICA_TOPOLOGY_PARSED'
        : 'NO_REPLICA_TOPOLOGY_PARSED',
    topologyFilesDistinct: topologyFilesDistinct.length === 2 &&
      topologyFilesDistinct[0] !== topologyFilesDistinct[1],
    connectivity,
    partitionCapabilities,
    replicas,
    trustBoundary: {
      topologyDeclarationsAreNotProofOfLiveConnections: true,
      tcpConnectionsAreObservedKernelSocketMetadataOnly: true,
      runnerHostIndependence: 'NOT_ESTABLISHED',
      chainAuthority: 'NOT_ESTABLISHED'
    }
  })
}

async function main() {
  const [provenancePath, networkRoot] = process.argv.slice(2)
  if (!provenancePath || !networkRoot) {
    fail('USAGE: node preSnapshotTopologyInventory.mjs <node-process-provenance.json> <network-root>')
  }
  const provenance = JSON.parse(await readFile(provenancePath, 'utf8'))
  const report = await collectTopologyInventory(provenance, networkRoot)
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stdout.write(JSON.stringify({
      schema: 'immortal-m1-cardano-topology-inventory-v1',
      status: 'FAIL',
      code: error.code ?? 'TOPOLOGY_INVENTORY_ERROR',
      message: String(error.message ?? error).slice(0, 2000)
    }, null, 2) + '\n')
    process.exitCode = 1
  })
}
