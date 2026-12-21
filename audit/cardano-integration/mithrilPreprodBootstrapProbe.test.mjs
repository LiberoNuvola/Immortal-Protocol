import test from 'node:test'
import assert from 'node:assert/strict'

import {
  MITHRIL_RELEASE,
  buildMithrilPreprodProbeReport,
  selectLatestPreprodSnapshot,
  validateGenesisVerificationKey,
  validatePreprodSnapshotDetail
} from './mithrilPreprodBootstrapProbe.mjs'

const genesisKey = '5b3132372c37332c3132342c3136312c362c3133372c3133312c3231332c3230372c3131372c3139382c38352c3137362c3139392c3136322c3234312c36382c3132332c3131392c3134352c31332c3233322c3234332c34392c3232392c322c3234392c3230352c3230352c33392c3233352c34345d'

function snapshot(overrides = {}) {
  return {
    hash: 'a'.repeat(64),
    merkle_root: 'b'.repeat(64),
    beacon: { epoch: 1300, immutable_file_number: 2400 },
    certificate_hash: 'c'.repeat(64),
    total_db_size_uncompressed: 95_000_000_000,
    cardano_node_version: '11.2.3',
    created_at: '2026-12-20T14:00:00Z',
    ...overrides
  }
}

function detail(record = snapshot(), overrides = {}) {
  return {
    hash: record.hash,
    merkle_root: record.merkle_root,
    beacon: record.beacon,
    certificate_hash: record.certificate_hash,
    network: 'preprod',
    immutables: { average_size_uncompressed: 65_000_000 },
    ancillary: { size_uncompressed: 1_100_000_000 },
    ...overrides
  }
}

test('pins the exact release-preprod Genesis Verification Key', () => {
  const result = validateGenesisVerificationKey(genesisKey)
  assert.equal(result.sha256, MITHRIL_RELEASE.genesisVerificationKeySha256)
  assert.throws(() => validateGenesisVerificationKey(genesisKey + '0'),
    /MITHRIL_PREPROD_GENESIS_KEY_PIN_MISMATCH/)
})

test('selects the most recent Cardano DB snapshot and probes before the final immutable', () => {
  const older = snapshot({
    hash: 'd'.repeat(64),
    merkle_root: 'e'.repeat(64),
    certificate_hash: 'f'.repeat(64),
    created_at: '2026-12-19T14:00:00Z',
    beacon: { epoch: 1299, immutable_file_number: 2390 }
  })
  const latest = selectLatestPreprodSnapshot([older, snapshot()])
  assert.equal(latest.hash, 'a'.repeat(64))
  assert.equal(latest.probeImmutableFileNumber, 2399)
  assert.ok(latest.probeImmutableFileNumber < latest.immutableFileNumber)
})

test('rejects empty snapshots, unsupported Cardano node versions and malformed hashes', () => {
  assert.throws(() => selectLatestPreprodSnapshot([]),
    /MITHRIL_PREPROD_NO_CARDANO_DB_SNAPSHOTS/)
  assert.throws(() => selectLatestPreprodSnapshot([
    snapshot({ cardano_node_version: '10.1.4' })
  ]), /MITHRIL_PREPROD_CARDANO_NODE_VERSION_NOT_IN_NETWORK_PROFILE/)
  assert.throws(() => selectLatestPreprodSnapshot([
    snapshot({ hash: 'not-a-digest' })
  ]), /MITHRIL_PREPROD_SNAPSHOT_HASH_INVALID/)
})

test('requires snapshot detail to agree with list metadata and release-preprod network', () => {
  const selected = selectLatestPreprodSnapshot([snapshot()])
  const result = validatePreprodSnapshotDetail(detail(), selected)
  assert.equal(result.network, 'preprod')
  assert.equal(result.probeImmutableFileNumber, 2399)
  assert.equal(result.ancillarySizeUncompressed, 1_100_000_000)
  assert.throws(() => validatePreprodSnapshotDetail(
    detail(snapshot(), { network: 'preview' }), selected
  ), /MITHRIL_PREPROD_SNAPSHOT_NETWORK_MISMATCH/)
  assert.throws(() => validatePreprodSnapshotDetail(
    detail(snapshot(), { certificate_hash: '1'.repeat(64) }), selected
  ), /MITHRIL_PREPROD_SNAPSHOT_DETAIL_LIST_MISMATCH/)
})

test('builds a certificate-and-partial-membership report without promoting source authority', () => {
  const selected = selectLatestPreprodSnapshot([snapshot()])
  const report = buildMithrilPreprodProbeReport({
    snapshot: selected,
    detail: detail(),
    genesisKey,
    clientVersion: '0.14.5',
    downloadedFiles: [{
      path: 'immutable/02399.primary',
      sizeBytes: 1024,
      sha256: '9'.repeat(64)
    }, {
      path: 'db/empty-marker',
      sizeBytes: 0,
      sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    }]
  })
  assert.equal(report.status, 'PASS')
  assert.equal(report.code, 'MITHRIL_CERTIFICATE_CHAIN_AND_PARTIAL_IMMUTABLE_MEMBERSHIP_VERIFIED')
  assert.equal(report.verifiedImmutableRange.start, 2399)
  assert.equal(report.verifiedImmutableRange.ancillaryIncluded, false)
  assert.equal(report.verifiedImmutableRange.ancillarySizeUncompressedExcluded, 1_100_000_000)
  assert.equal(report.trustBoundary.ancillaryFilesIncluded, false)
  assert.equal(report.verifiedImmutableRange.downloadedFiles.find(x => x.path === 'db/empty-marker').sizeBytes, 0)
  assert.equal(report.verifiedImmutableRange.totalDownloadedBytes, 1024)
  assert.equal(report.trustBoundary.sourceAuthority, 'NOT_ESTABLISHED')
  assert.equal(report.trustBoundary.fullUtxoCompleteness, 'NOT_ESTABLISHED')
  assert.equal(report.trustBoundary.lastImmutableFileInCoreCertificate, false)
  assert.throws(() => buildMithrilPreprodProbeReport({
    snapshot: selected,
    detail: detail(),
    genesisKey,
    clientVersion: '0.14.4',
    downloadedFiles: [{ path: 'x', sizeBytes: 1, sha256: '9'.repeat(64) }]
  }), /MITHRIL_PREPROD_CLIENT_VERSION_MISMATCH/)
  assert.throws(() => buildMithrilPreprodProbeReport({
    snapshot: selected,
    detail: detail(),
    genesisKey,
    clientVersion: '0.14.5',
    downloadedFiles: []
  }), /MITHRIL_PREPROD_NO_IMMUTABLE_FILES_DOWNLOADED/)
})
