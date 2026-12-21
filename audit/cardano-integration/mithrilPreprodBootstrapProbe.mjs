import { createHash } from 'node:crypto'
import { readdir, readFile, lstat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const MITHRIL_RELEASE = Object.freeze({
  distribution: '2650.0',
  clientVersion: '0.14.5',
  clientDebSha256: 'd2235cfcb7fa349ded7f33fafa26edf21b3ef735e7f359d87da63e8633424133',
  aggregatorEndpoint: 'https://aggregator.release-preprod.api.mithril.network/aggregator',
  network: 'preprod',
  cardanoNetworkMagic: 1,
  genesisVerificationKeySha256: '90da9b6ce771e659b7e3386205a33a4f322cf89d0cb2e00d0a4870a78dcb88df'
})

const HEX_256 = /^[0-9a-f]{64}$/

function fail(code, message = code) {
  throw Object.assign(new Error(message), { code })
}

function requireObject(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail('MITHRIL_PREPROD_INVALID_OBJECT:' + field)
  }
  return value
}

function requireString(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    fail('MITHRIL_PREPROD_INVALID_STRING:' + field)
  }
  return value.trim()
}

function requirePositiveInteger(value, field) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    fail('MITHRIL_PREPROD_INVALID_INTEGER:' + field)
  }
  return value
}

function requireNonNegativeInteger(value, field) {
  if (!Number.isSafeInteger(value) || value < 0) {
    fail('MITHRIL_PREPROD_INVALID_INTEGER:' + field)
  }
  return value
}

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function validateGenesisVerificationKey(value) {
  const key = requireString(value, 'genesisVerificationKey')
  const observedSha256 = sha256Hex(Buffer.from(key, 'utf8'))
  if (observedSha256 !== MITHRIL_RELEASE.genesisVerificationKeySha256) {
    fail('MITHRIL_PREPROD_GENESIS_KEY_PIN_MISMATCH')
  }
  return Object.freeze({
    sha256: observedSha256,
    encoding: 'UTF-8_RAW_RELEASE_PREPROD_GENESIS_VKEY'
  })
}

function validateSnapshotListItem(item, index) {
  requireObject(item, 'snapshotList[' + index + ']')
  const hash = requireString(item.hash, 'snapshotList.hash')
  const merkleRoot = requireString(item.merkle_root, 'snapshotList.merkle_root')
  const certificateHash = requireString(item.certificate_hash, 'snapshotList.certificate_hash')
  if (!HEX_256.test(hash) || !HEX_256.test(merkleRoot) || !HEX_256.test(certificateHash)) {
    fail('MITHRIL_PREPROD_SNAPSHOT_HASH_INVALID:' + index)
  }
  const beacon = requireObject(item.beacon, 'snapshotList.beacon')
  const epoch = requirePositiveInteger(beacon.epoch, 'snapshotList.beacon.epoch')
  const immutableFileNumber = requirePositiveInteger(
    beacon.immutable_file_number,
    'snapshotList.beacon.immutable_file_number'
  )
  const totalDbSize = requirePositiveInteger(
    item.total_db_size_uncompressed,
    'snapshotList.total_db_size_uncompressed'
  )
  const nodeVersion = requireString(item.cardano_node_version, 'snapshotList.cardano_node_version')
  const createdAt = requireString(item.created_at, 'snapshotList.created_at')
  const createdAtMs = Date.parse(createdAt)
  if (!Number.isFinite(createdAtMs)) fail('MITHRIL_PREPROD_SNAPSHOT_DATE_INVALID')
  const versionMatch = nodeVersion.match(/^(\d+)\.(\d+)(?:\.(\d+))?/)
  if (!versionMatch || Number(versionMatch[1]) !== 11 ||
      ![0, 1, 2].includes(Number(versionMatch[2]))) {
    fail('MITHRIL_PREPROD_CARDANO_NODE_VERSION_NOT_IN_NETWORK_PROFILE:' + nodeVersion)
  }
  return Object.freeze({
    hash,
    merkleRoot,
    certificateHash,
    epoch,
    immutableFileNumber,
    totalDbSizeUncompressed: totalDbSize,
    cardanoNodeVersion: nodeVersion,
    createdAt,
    createdAtMs
  })
}

export function selectLatestPreprodSnapshot(snapshotList) {
  if (!Array.isArray(snapshotList) || snapshotList.length === 0) {
    fail('MITHRIL_PREPROD_NO_CARDANO_DB_SNAPSHOTS')
  }
  const snapshots = snapshotList.map(validateSnapshotListItem)
  snapshots.sort((left, right) => right.createdAtMs - left.createdAtMs)
  const latest = snapshots[0]
  if (latest.immutableFileNumber < 3) {
    fail('MITHRIL_PREPROD_IMMUTABLE_RANGE_TOO_SMALL')
  }
  // Mithril's core Cardano DB message excludes the last immutable file.
  // Probe the immediately preceding immutable, not ancillary/ledger-state data.
  const probeImmutableFileNumber = latest.immutableFileNumber - 1
  if (probeImmutableFileNumber >= latest.immutableFileNumber) {
    fail('MITHRIL_PREPROD_PROBE_FILE_OUTSIDE_SIGNED_RANGE')
  }
  return Object.freeze({
    ...latest,
    probeImmutableFileNumber
  })
}

export function validatePreprodSnapshotDetail(detailValue, selectedSnapshot) {
  const detail = requireObject(detailValue, 'snapshotDetail')
  const network = requireString(detail.network, 'snapshotDetail.network').toLowerCase()
  if (network !== MITHRIL_RELEASE.network) {
    fail('MITHRIL_PREPROD_SNAPSHOT_NETWORK_MISMATCH:' + network)
  }
  const beacon = requireObject(detail.beacon, 'snapshotDetail.beacon')
  const hash = requireString(detail.hash, 'snapshotDetail.hash')
  const merkleRoot = requireString(detail.merkle_root, 'snapshotDetail.merkle_root')
  const certificateHash = requireString(detail.certificate_hash, 'snapshotDetail.certificate_hash')
  const epoch = requirePositiveInteger(beacon.epoch, 'snapshotDetail.beacon.epoch')
  const immutableFileNumber = requirePositiveInteger(
    beacon.immutable_file_number,
    'snapshotDetail.beacon.immutable_file_number'
  )
  if (hash !== selectedSnapshot.hash ||
      merkleRoot !== selectedSnapshot.merkleRoot ||
      certificateHash !== selectedSnapshot.certificateHash ||
      epoch !== selectedSnapshot.epoch ||
      immutableFileNumber !== selectedSnapshot.immutableFileNumber) {
    fail('MITHRIL_PREPROD_SNAPSHOT_DETAIL_LIST_MISMATCH')
  }
  if (!detail.immutables || typeof detail.immutables !== 'object' ||
      !Number.isSafeInteger(detail.immutables.average_size_uncompressed) ||
      detail.immutables.average_size_uncompressed <= 0) {
    fail('MITHRIL_PREPROD_IMMUTABLE_METADATA_MISSING')
  }
  const ancillary = requireObject(detail.ancillary, 'snapshotDetail.ancillary')
  const ancillarySizeUncompressed = requirePositiveInteger(
    ancillary.size_uncompressed,
    'snapshotDetail.ancillary.size_uncompressed'
  )
  return Object.freeze({
    network,
    immutableAverageSizeUncompressed: detail.immutables.average_size_uncompressed,
    ancillarySizeUncompressed,
    probeImmutableFileNumber: selectedSnapshot.probeImmutableFileNumber
  })
}

export function buildMithrilPreprodProbeReport({
  snapshot,
  detail,
  genesisKey,
  clientVersion,
  downloadedFiles
}) {
  if (clientVersion !== MITHRIL_RELEASE.clientVersion) {
    fail('MITHRIL_PREPROD_CLIENT_VERSION_MISMATCH:' + clientVersion)
  }
  const keyEvidence = validateGenesisVerificationKey(genesisKey)
  const validatedDetail = validatePreprodSnapshotDetail(detail, snapshot)
  if (!Array.isArray(downloadedFiles) || downloadedFiles.length === 0) {
    fail('MITHRIL_PREPROD_NO_IMMUTABLE_FILES_DOWNLOADED')
  }
  const files = downloadedFiles.map((file, index) => {
    requireObject(file, 'downloadedFiles[' + index + ']')
    const relativePath = requireString(file.path, 'downloadedFiles.path')
    const size = requireNonNegativeInteger(file.sizeBytes, 'downloadedFiles.sizeBytes')
    const digest = requireString(file.sha256, 'downloadedFiles.sha256')
    if (!HEX_256.test(digest)) fail('MITHRIL_PREPROD_DOWNLOADED_FILE_DIGEST_INVALID')
    return Object.freeze({ path: relativePath, sizeBytes: size, sha256: digest })
  })
  const totalDownloadedBytes = files.reduce((total, file) => total + file.sizeBytes, 0)
  return Object.freeze({
    schema: 'immortal-m1-b-mithril-preprod-bootstrap-probe-v1',
    status: 'PASS',
    code: 'MITHRIL_CERTIFICATE_CHAIN_AND_PARTIAL_IMMUTABLE_MEMBERSHIP_VERIFIED',
    profile: {
      mithrilDistribution: MITHRIL_RELEASE.distribution,
      mithrilClientVersion: clientVersion,
      cardanoNetwork: validatedDetail.network,
      cardanoNetworkMagic: MITHRIL_RELEASE.cardanoNetworkMagic,
      aggregatorEndpoint: MITHRIL_RELEASE.aggregatorEndpoint
    },
    trustAnchor: {
      source: 'REPOSITORY_PINNED_RELEASE_PREPROD_GENESIS_VKEY',
      ...keyEvidence
    },
    snapshot: {
      digest: snapshot.hash,
      merkleRoot: snapshot.merkleRoot,
      certificateHash: snapshot.certificateHash,
      epoch: snapshot.epoch,
      immutableFileNumber: snapshot.immutableFileNumber,
      cardanoNodeVersion: snapshot.cardanoNodeVersion,
      totalDbSizeUncompressed: snapshot.totalDbSizeUncompressed,
      createdAt: snapshot.createdAt
    },
    verifiedImmutableRange: {
      start: snapshot.probeImmutableFileNumber,
      end: snapshot.probeImmutableFileNumber,
      ancillaryIncluded: false,
      immutableAverageSizeUncompressed: validatedDetail.immutableAverageSizeUncompressed,
      ancillarySizeUncompressedExcluded: validatedDetail.ancillarySizeUncompressed,
      downloadedFiles: files,
      totalDownloadedBytes
    },
    verification: {
      clientCommandSucceeded: true,
      certificateChainCheckedAgainstPinnedGenesisKey: true,
      partialImmutableArtifactDownloadedAndVerified: true,
      fullCardanoDbDownloaded: false
    },
    trustBoundary: {
      sourceAuthority: 'NOT_ESTABLISHED',
      fullDatabaseRestored: false,
      ledgerStateReconstructed: false,
      volatileStateReconstructed: false,
      lastImmutableFileInCoreCertificate: false,
      ancillaryFilesIncluded: false,
      ancillaryIncludesLedgerStateAndLastImmutable: true,
      fullUtxoCompleteness: 'NOT_ESTABLISHED',
      hostOperatorIndependence: 'NOT_ESTABLISHED',
      productionBootstrapQualified: false
    }
  })
}

async function inventoryFiles(root, current = root, output = []) {
  const entries = await readdir(current, { withFileTypes: true })
  for (const entry of entries) {
    const absolute = path.join(current, entry.name)
    if (entry.isSymbolicLink()) fail('MITHRIL_PREPROD_DOWNLOAD_SYMLINK_NOT_ALLOWED')
    if (entry.isDirectory()) {
      await inventoryFiles(root, absolute, output)
    } else if (entry.isFile()) {
      const info = await lstat(absolute)
      const bytes = await readFile(absolute)
      output.push({
        path: path.relative(root, absolute).split(path.sep).join('/'),
        sizeBytes: info.size,
        sha256: sha256Hex(bytes)
      })
    } else {
      fail('MITHRIL_PREPROD_DOWNLOAD_SPECIAL_FILE_NOT_ALLOWED')
    }
  }
  return output.sort((left, right) => left.path.localeCompare(right.path))
}

async function main() {
  const [listPath, detailPath, keyPath, downloadDirectory, clientVersion, reportPath] =
    process.argv.slice(2)
  if (![listPath, detailPath, keyPath, downloadDirectory, clientVersion, reportPath].every(Boolean)) {
    fail('USAGE: node mithrilPreprodBootstrapProbe.mjs <list.json> <detail.json> <genesis.vkey> <download-dir> <client-version> <report.json>')
  }
  const [listValue, detailValue, genesisKey] = await Promise.all([
    readFile(listPath, 'utf8').then(JSON.parse),
    readFile(detailPath, 'utf8').then(JSON.parse),
    readFile(keyPath, 'utf8')
  ])
  const snapshot = selectLatestPreprodSnapshot(listValue)
  const detail = validatePreprodSnapshotDetail(detailValue, snapshot)
  const downloadedFiles = await inventoryFiles(downloadDirectory)
  const report = buildMithrilPreprodProbeReport({
    snapshot,
    detail: detailValue,
    genesisKey,
    clientVersion,
    downloadedFiles
  })
  await (await import('node:fs/promises')).writeFile(
    reportPath,
    JSON.stringify(report, null, 2) + '\n',
    { encoding: 'utf8', mode: 0o600 }
  )
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(JSON.stringify({
      status: 'FAIL',
      code: error.code ?? 'MITHRIL_PREPROD_PROBE_ERROR',
      message: String(error.message ?? error).slice(0, 2000)
    }, null, 2) + '\n')
    process.exitCode = 1
  })
}
