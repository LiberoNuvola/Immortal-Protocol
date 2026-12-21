import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { lstat, readFile, readdir, realpath } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

function fail(code, message = code) {
  throw Object.assign(new Error(message), { code })
}

function requiredString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail('NODE_PROVENANCE_INVALID_STRING:' + field)
  }
  return value
}

function requiredInteger(value, field) {
  if (!Number.isSafeInteger(value) || value < 1) {
    fail('NODE_PROVENANCE_INVALID_INTEGER:' + field)
  }
  return value
}

function normalizePath(value, field) {
  const resolved = path.resolve(requiredString(value, field))
  if (!path.isAbsolute(resolved)) fail('NODE_PROVENANCE_PATH_NOT_ABSOLUTE:' + field)
  return resolved
}

export function extractProcessOption(argv, option) {
  if (!Array.isArray(argv) || typeof option !== 'string' || !option.startsWith('--')) {
    throw new TypeError('PROCESS_OPTION_ARGUMENTS_INVALID')
  }
  const exactIndex = argv.indexOf(option)
  if (exactIndex >= 0) return argv[exactIndex + 1] ?? null
  const prefix = option + '='
  const equalForm = argv.find(value => typeof value === 'string' && value.startsWith(prefix))
  return equalForm === undefined ? null : equalForm.slice(prefix.length)
}

export function resolveProcessArgumentPath(processCwd, processPath) {
  if (typeof processCwd !== 'string' || processCwd.trim() === '' ||
      typeof processPath !== 'string' || processPath.trim() === '') {
    throw new TypeError('PROCESS_ARGUMENT_PATH_INVALID')
  }
  return path.resolve(processCwd, processPath)
}

export async function resolveCanonicalProcessPath(processCwd, processPath) {
  const candidate = resolveProcessArgumentPath(processCwd, processPath)
  try {
    return await realpath(candidate)
  } catch {
    // Preserve a deterministic absolute candidate; the caller's later
    // existence/type/hash checks remain fail-closed.
    return candidate
  }
}

export function resolveListenerPid(ssOutput, host, port) {
  const needle = host + ':' + String(port)
  const lines = String(ssOutput).split(/\r?\n/).filter(line =>
    line.includes(needle) && /\bLISTEN\b/.test(line)
  )
  if (lines.length !== 1) {
    fail('NODE_PROVENANCE_LISTENER_CARDINALITY_INVALID:' + needle)
  }
  const pidMatches = [...lines[0].matchAll(/\bpid=(\d+)\b/g)]
  if (pidMatches.length !== 1) {
    fail('NODE_PROVENANCE_LISTENER_PID_UNAVAILABLE:' + needle)
  }
  return Number(pidMatches[0][1])
}

async function readProcess(procRoot, pid) {
  const base = path.join(procRoot, String(pid))
  const [rawCommand, executable] = await Promise.all([
    readFile(path.join(base, 'cmdline')),
    realpath(path.join(base, 'exe'))
  ])
  const argv = rawCommand.toString('utf8').split('\0').filter(Boolean)
  if (argv.length === 0) fail('NODE_PROVENANCE_PROCESS_CMDLINE_EMPTY:' + pid)
  return { pid, argv, executable }
}

async function scanProcesses(procRoot) {
  const entries = await readdir(procRoot, { withFileTypes: true })
  const processes = []
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^\d+$/.test(entry.name)) continue
    try {
      processes.push(await readProcess(procRoot, Number(entry.name)))
    } catch (_) {
      // Processes can exit while /proc is scanned. They are not candidates.
    }
  }
  return processes
}

async function hashFile(filePath) {
  const bytes = await readFile(filePath)
  return createHash('sha256').update(bytes).digest('hex')
}

async function collectGenesisFiles(networkRoot) {
  const results = []
  async function visit(directory) {
    const entries = await readdir(directory, { withFileTypes: true })
    for (const entry of entries) {
      const absolute = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        await visit(absolute)
      } else if (entry.isFile() && /genesis/i.test(absolute) &&
          !/\.(?:skey|vkey|key|pem|seed|secret)$/i.test(entry.name)) {
        const relativePath = path.relative(networkRoot, absolute).split(path.sep).join('/')
        results.push({
          path: relativePath,
          sha256: await hashFile(absolute)
        })
      }
    }
  }
  await visit(networkRoot)
  results.sort((left, right) => left.path.localeCompare(right.path))
  if (results.length === 0) fail('NODE_PROVENANCE_GENESIS_FILES_NOT_FOUND')
  return results
}

async function findExactlyOneNodeProcess(processes, expectedBinary, socketPath, procRoot) {
  const candidates = []
  const matches = []
  for (const processInfo of processes) {
    if (processInfo.executable !== expectedBinary) continue
    const processSocket = extractProcessOption(processInfo.argv, '--socket-path')
    if (processSocket === null) continue
    let processCwd
    try {
      processCwd = await realpath(path.join(procRoot, String(processInfo.pid), 'cwd'))
    } catch (_) {
      continue
    }
    const resolvedSocketPath = await resolveCanonicalProcessPath(processCwd, processSocket)
    candidates.push({
      pid: processInfo.pid,
      executable: processInfo.executable,
      argv0: processInfo.argv[0],
      socketPath: processSocket,
      resolvedSocketPath,
      configPath: extractProcessOption(processInfo.argv, '--config')
    })
    if (resolvedSocketPath === socketPath) matches.push({ ...processInfo, cwd: processCwd })
  }
  if (matches.length !== 1) {
    fail(
      'NODE_PROVENANCE_CARDANO_NODE_PROCESS_CARDINALITY_INVALID:' + socketPath,
      JSON.stringify({
        code: 'NODE_PROVENANCE_CARDANO_NODE_PROCESS_CARDINALITY_INVALID',
        expectedBinary,
        expectedSocketPath: socketPath,
        matchCount: matches.length,
        candidateProcesses: candidates
      })
    )
  }
  return matches[0]
}

function assertSocket(socketPath) {
  return lstat(socketPath).then(info => {
    if (!info.isSocket()) fail('NODE_PROVENANCE_NODE_PATH_NOT_SOCKET:' + socketPath)
  })
}

export function validateNodeProcessProvenanceReport(report, expected) {
  if (!report || report.schema !== 'immortal-m1a-node-process-provenance-v1' ||
      report.status !== 'PASS' ||
      report.code !== 'NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED') {
    fail('NODE_PROVENANCE_REPORT_NOT_QUALIFIED')
  }
  if (!expected || report.network?.networkMagic !== expected.networkMagic ||
      report.network?.networkId !== expected.networkId) {
    fail('NODE_PROVENANCE_NETWORK_IDENTITY_MISMATCH')
  }
  if (!/^[0-9a-f]{64}$/.test(report.ogmiosNodeConfig?.sha256 ?? '') ||
      !/^[0-9a-f]{64}$/.test(report.binaries?.cardanoNode?.sha256 ?? '') ||
      !/^[0-9a-f]{64}$/.test(report.binaries?.ogmios?.sha256 ?? '') ||
      !Array.isArray(report.genesisFiles) || report.genesisFiles.length === 0 ||
      report.genesisFiles.some(item => !/^[0-9a-f]{64}$/.test(item.sha256 ?? '')) ||
      !Array.isArray(report.nodeProcessConfigs) || report.nodeProcessConfigs.length !== 2 ||
      report.nodeProcessConfigs.some(item => !/^[0-9a-f]{64}$/.test(item.sha256 ?? ''))) {
    fail('NODE_PROVENANCE_FINGERPRINTS_INCOMPLETE')
  }
  if (report.trustBoundary?.authority !== 'NOT_ESTABLISHED' ||
      report.trustBoundary?.runnerHostIndependence !== 'NOT_ESTABLISHED') {
    fail('NODE_PROVENANCE_TRUST_BOUNDARY_INVALID')
  }
  if (!Array.isArray(report.replicas) || report.replicas.length !== 2 ||
      !Array.isArray(expected.replicas) || expected.replicas.length !== 2) {
    fail('NODE_PROVENANCE_REPLICA_CARDINALITY_INVALID')
  }
  for (const expectedReplica of expected.replicas) {
    const observed = report.replicas.find(item => item.id === expectedReplica.id)
    const processConfig = report.nodeProcessConfigs.find(item => item.replicaId === expectedReplica.id)
    if (!observed || !processConfig ||
        processConfig.sha256 !== observed.node?.configSha256 ||
        observed.node?.socketPath !== expectedReplica.nodeSocketPath ||
        observed.ogmios?.host !== '127.0.0.1' ||
        observed.ogmios?.port !== expectedReplica.ogmiosPort ||
        observed.ogmios?.listenerPid !== observed.ogmios?.pid ||
        observed.node?.pid === observed.ogmios?.pid ||
        !Number.isSafeInteger(observed.node?.pid) ||
        !Number.isSafeInteger(observed.ogmios?.pid)) {
      fail('NODE_PROVENANCE_REPLICA_BINDING_MISMATCH:' + expectedReplica.id)
    }
  }
  return Object.freeze({
    status: 'PASS',
    code: report.code,
    networkMagic: report.network.networkMagic,
    ogmiosNodeConfigSha256: report.ogmiosNodeConfig.sha256,
    cardanoNodeBinarySha256: report.binaries.cardanoNode.sha256,
    ogmiosBinarySha256: report.binaries.ogmios.sha256,
    genesisFileCount: report.genesisFiles.length,
    replicaCount: report.replicas.length,
    processBinding: 'VERIFIED_WITHIN_SAME_RUNNER_KERNEL',
    authority: 'NOT_ESTABLISHED',
    runnerHostIndependence: 'NOT_ESTABLISHED'
  })
}

export async function collectNodeProcessProvenance(configValue, {
  procRoot = '/proc',
  ssOutput = null
} = {}) {
  const config = configValue
  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    fail('NODE_PROVENANCE_CONFIG_INVALID')
  }
  if (process.platform !== 'linux' && procRoot === '/proc') {
    fail('NODE_PROVENANCE_REQUIRES_LINUX_PROCFS')
  }

  const networkMagic = requiredInteger(config.networkMagic, 'networkMagic')
  const networkId = requiredString(config.networkId, 'networkId')
  if (networkId !== 'cardano-private-testnet-magic-' + networkMagic) {
    fail('NODE_PROVENANCE_NETWORK_ID_LABEL_MISMATCH')
  }
  const networkRoot = await realpath(normalizePath(config.networkRoot, 'networkRoot'))
  const nodeConfigPath = await realpath(normalizePath(config.nodeConfigPath, 'nodeConfigPath'))
  const nodeBinaryPath = await realpath(normalizePath(config.nodeBinaryPath, 'nodeBinaryPath'))
  const ogmiosBinaryPath = await realpath(normalizePath(config.ogmiosBinaryPath, 'ogmiosBinaryPath'))
  if (!nodeConfigPath.startsWith(networkRoot + path.sep)) {
    fail('NODE_PROVENANCE_NODE_CONFIG_OUTSIDE_NETWORK_ROOT')
  }

  if (!Array.isArray(config.replicas) || config.replicas.length !== 2) {
    fail('NODE_PROVENANCE_REQUIRES_TWO_REPLICAS')
  }
  const processes = await scanProcesses(procRoot)
  const listeners = ssOutput === null
    ? execFileSync('ss', ['-ltnp'], { encoding: 'utf8' })
    : String(ssOutput)
  const ids = new Set()
  const sockets = new Set()
  const ogmiosPids = new Set()
  const replicas = []

  for (const candidate of config.replicas) {
    const id = requiredString(candidate.id, 'replica.id')
    if (ids.has(id)) fail('NODE_PROVENANCE_REPLICA_ID_DUPLICATE')
    ids.add(id)
    const nodeSocketPath = await realpath(normalizePath(candidate.nodeSocketPath, id + '.nodeSocketPath'))
    const port = requiredInteger(candidate.ogmiosPort, id + '.ogmiosPort')
    const ogmiosPid = requiredInteger(candidate.ogmiosPid, id + '.ogmiosPid')
    if (sockets.has(nodeSocketPath) || ogmiosPids.has(ogmiosPid)) {
      fail('NODE_PROVENANCE_REPLICA_PROCESS_OR_SOCKET_DUPLICATE')
    }
    sockets.add(nodeSocketPath)
    ogmiosPids.add(ogmiosPid)
    await assertSocket(nodeSocketPath)

    const nodeProcess = await findExactlyOneNodeProcess(
      processes, nodeBinaryPath, nodeSocketPath, procRoot
    )
    const processNodeConfigArg = extractProcessOption(nodeProcess.argv, '--config')
    if (processNodeConfigArg === null) {
      fail('NODE_PROVENANCE_CARDANO_NODE_CONFIG_ARGUMENT_MISSING:' + id)
    }
    const processNodeConfigPath = await resolveCanonicalProcessPath(
      nodeProcess.cwd, processNodeConfigArg
    )
    if (!processNodeConfigPath.startsWith(networkRoot + path.sep)) {
      fail('NODE_PROVENANCE_CARDANO_NODE_CONFIG_OUTSIDE_NETWORK_ROOT:' + id)
    }
    const nodeProcessConfigSha256 = await hashFile(processNodeConfigPath)
    const ogmiosProcess = await readProcess(procRoot, ogmiosPid)
    if (ogmiosProcess.executable !== ogmiosBinaryPath) {
      fail('NODE_PROVENANCE_OGMIOS_EXECUTABLE_MISMATCH:' + id)
    }
    const ogmiosSocket = extractProcessOption(ogmiosProcess.argv, '--node-socket')
    const ogmiosConfig = extractProcessOption(ogmiosProcess.argv, '--node-config')
    const host = extractProcessOption(ogmiosProcess.argv, '--host')
    const processPort = Number(extractProcessOption(ogmiosProcess.argv, '--port'))
    const ogmiosCwd = await realpath(path.join(procRoot, String(ogmiosPid), 'cwd'))
    const resolvedOgmiosSocket = ogmiosSocket === null
      ? null
      : await resolveCanonicalProcessPath(ogmiosCwd, ogmiosSocket)
    const resolvedOgmiosConfig = ogmiosConfig === null
      ? null
      : await resolveCanonicalProcessPath(ogmiosCwd, ogmiosConfig)
    if (resolvedOgmiosSocket !== nodeSocketPath ||
        resolvedOgmiosConfig !== nodeConfigPath ||
        host !== '127.0.0.1' || processPort !== port) {
      fail('NODE_PROVENANCE_OGMIOS_ARGUMENT_BINDING_MISMATCH:' + id)
    }
    const listenerPid = resolveListenerPid(listeners, '127.0.0.1', port)
    if (listenerPid !== ogmiosPid) {
      fail('NODE_PROVENANCE_LISTENER_PROCESS_MISMATCH:' + id)
    }
    replicas.push({
      id,
      node: {
        pid: nodeProcess.pid,
        executable: nodeProcess.executable,
        socketPath: nodeSocketPath,
        configPath: processNodeConfigPath,
        configSha256: nodeProcessConfigSha256
      },
      ogmios: {
        pid: ogmiosProcess.pid,
        executable: ogmiosProcess.executable,
        nodeSocketPath,
        nodeConfigPath,
        host,
        port,
        listenerPid
      }
    })
  }

  if (new Set(replicas.map(item => item.node.pid)).size !== 2) {
    fail('NODE_PROVENANCE_CARDANO_NODE_PROCESS_NOT_INDEPENDENT')
  }

  const [nodeConfigSha256, cardanoNodeSha256, ogmiosSha256, genesisFiles] = await Promise.all([
    hashFile(nodeConfigPath),
    hashFile(nodeBinaryPath),
    hashFile(ogmiosBinaryPath),
    collectGenesisFiles(networkRoot)
  ])
  const nodeProcessConfigs = replicas.map(item => ({
    replicaId: item.id,
    path: path.relative(networkRoot, item.node.configPath).split(path.sep).join('/'),
    sha256: item.node.configSha256
  }))

  return Object.freeze({
    schema: 'immortal-m1a-node-process-provenance-v1',
    status: 'PASS',
    code: 'NODE_PROCESS_TO_SOCKET_BINDING_VERIFIED',
    network: { networkId, networkMagic },
    ogmiosNodeConfig: { path: path.relative(networkRoot, nodeConfigPath).split(path.sep).join('/'), sha256: nodeConfigSha256 },
    nodeProcessConfigs,
    binaries: {
      cardanoNode: { sha256: cardanoNodeSha256 },
      ogmios: { sha256: ogmiosSha256 }
    },
    genesisFiles,
    replicas,
    trustBoundary: {
      processBinding: 'VERIFIED_WITHIN_SAME_RUNNER_KERNEL',
      nodeConsensusValidation: 'NOT_INDEPENDENTLY_REPROVEN_BY_THIS_CHECK',
      runnerHostIndependence: 'NOT_ESTABLISHED',
      operatorIndependence: 'NOT_ESTABLISHED',
      authority: 'NOT_ESTABLISHED',
      productionCompletenessClaim: false
    }
  })
}

async function main() {
  const configPath = process.argv[2]
  if (!configPath) fail('USAGE: node preSnapshotNodeProcessProvenance.mjs <config.json>')
  const config = JSON.parse(await readFile(configPath, 'utf8'))
  const report = await collectNodeProcessProvenance(config)
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stdout.write(JSON.stringify({
      schema: 'immortal-m1a-node-process-provenance-v1',
      status: 'FAIL',
      code: error.code ?? 'NODE_PROVENANCE_ERROR',
      message: error.message
    }, null, 2) + '\n')
    process.exitCode = 1
  })
}
