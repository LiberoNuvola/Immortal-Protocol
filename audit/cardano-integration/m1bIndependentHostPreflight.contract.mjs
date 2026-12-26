import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

import {
  M1B_INDEPENDENT_HOST_PROFILE,
  evaluateM1BIndependentHostPreflight,
  hashGenesisVkeyRawBytes,
  isMithrilClientPackageProvenanceValid,
  parseM1BAttestationJson
} from './m1bIndependentHostPreflight.mjs'

function validInput(overrides = {}) {
  return {
    platform: 'linux',
    arch: 'x64',
    euid: 1001,
    kernelRelease: '6.8.0-test',
    containerized: false,
    cpuCount: 4,
    minimumCpuMHz: 2400,
    memoryBytes: 32 * 1024 ** 3,
    freeDiskBytes: 400_000_000_000,
    restoreFilesystemWritable: true,
    cardanoNodeVersion: 'cardano-node 11.2.4 - linux-x86_64',
    cardanoNodeBinarySha256: 'a'.repeat(64),
    mithrilClientVersion: 'mithril-client 0.14.5+bf2724d',
    mithrilClientDebPackageName: 'mithril-client-cli',
    mithrilClientDebPackageVersion: '0.14.5+bf2724d-1',
    mithrilClientDebPackageArchitecture: 'amd64',
    mithrilClientInstalledPackageName: 'mithril-client-cli',
    mithrilClientInstalledPackageVersion: '0.14.5+bf2724d-1',
    mithrilClientInstalledPackageArchitecture: 'amd64',
    mithrilClientInstalledPackageStatus: 'install ok installed',
    mithrilClientBinaryOwnedByPackage: true,
    mithrilClientBinaryMatchesPackagePayload: true,
    mithrilClientDebSha256: M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebSha256,
    outOfBandMithrilClientDebSha256: M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebSha256,
    mithrilClientBinarySha256: 'b'.repeat(64),
    genesisVkeySha256: M1B_INDEPENDENT_HOST_PROFILE.genesisVerificationKeySha256,
    outOfBandGenesisVkeySha256: M1B_INDEPENDENT_HOST_PROFILE.genesisVerificationKeySha256,
    genesisVkeyOutsideCheckout: true,
    attestationOutsideCheckout: true,
    attestationPermissionsSecure: true,
    attestationSchemaValid: true,
    claimedHostIsDifferent: true,
    claimedOperatorIsDifferent: true,
    attesterIsIndependent: true,
    independenceEvidenceReferencesPresent: true,
    hostAttestationSha256: 'c'.repeat(64),
    githubActions: false,
    runnerEnvironment: 'standalone',
    backend: 'InMemory',
    createdAt: '2026-12-21T18:00:00.000Z',
    attestationIssuedAt: '2026-12-21T17:00:00.000Z',
    ...overrides
  }
}

test('passes bounded host prerequisites but never promotes source authority', () => {
  const report = evaluateM1BIndependentHostPreflight(validInput())
  assert.equal(report.status, 'PREFLIGHT_PASS_REQUIRES_EXTERNAL_INDEPENDENCE_REVIEW')
  assert.equal(report.code, 'M1B_HOST_CAPACITY_AND_ATTESTATION_PREFLIGHT_PASS')
  assert.deepEqual(report.blockers, [])
  assert.equal(report.authorityBoundary.restorePerformed, false)
  assert.equal(report.authorityBoundary.sourceAuthority, 'NOT_ESTABLISHED')
  assert.equal(report.authorityBoundary.hostOperatorIndependence, 'NOT_ESTABLISHED')
  assert.equal(report.authorityBoundary.fullUtxoCompleteness, 'NOT_ESTABLISHED')
  assert.equal(report.authorityBoundary.ancillaryFilesIncluded, false)
  assert.equal(Object.hasOwn(report.observed, 'attestationIdentifierDigests'), false)
  assert.equal(report.observed.hostAttestationSha256, 'c'.repeat(64))
})

test('blocks GitHub-hosted runners even when the remaining measurements pass', () => {
  const report = evaluateM1BIndependentHostPreflight(validInput({
    githubActions: true,
    runnerEnvironment: 'github-hosted'
  }))
  assert.equal(report.status, 'BLOCKED')
  assert.ok(report.blockers.includes('runner_not_github_hosted'))
})

test('blocks wrong operating system, architecture and root execution', () => {
  for (const [field, value, blocker] of [
    ['platform', 'win32', 'linux_x64'],
    ['arch', 'arm64', 'linux_x64'],
    ['euid', 0, 'non_root_execution']
  ]) {
    const report = evaluateM1BIndependentHostPreflight(validInput({ [field]: value }))
    assert.ok(report.blockers.includes(blocker), `${field} must fail closed`)
  }
})

test('enforces CPU, 24 GB RAM, 300 GB free disk and Cardano node minimum', () => {
  const cases = [
    [{ containerized: true }, 'host_not_containerized'],
    [{ cpuCount: 1 }, 'cpu_core_count'],
    [{ memoryBytes: 8 * 1024 ** 3, backend: 'OnDisk' }, 'memory_24gb'],
    [{ freeDiskBytes: 299_999_999_999 }, 'restore_disk_free'],
    [{ restoreFilesystemWritable: false }, 'restore_filesystem_writable'],
    [{ cardanoNodeVersion: 'cardano-node 11.2.3' }, 'cardano_node_version'],
    [{ cardanoNodeVersion: 'cardano-node 11.2.4-rc1' }, 'cardano_node_version']
  ]
  for (const [override, blocker] of cases) {
    const report = evaluateM1BIndependentHostPreflight(validInput(override))
    assert.ok(report.blockers.includes(blocker), `${blocker} must fail closed`)
  }
})

test('requires exact Mithril CLI token, installed package identity and executable payload provenance', () => {
  const wrongClient = evaluateM1BIndependentHostPreflight(validInput({ mithrilClientVersion: 'mithril-client 0.14.4' }))
  assert.ok(wrongClient.blockers.includes('mithril_client_version'))

  const suffixLookalike = evaluateM1BIndependentHostPreflight(validInput({
    mithrilClientVersion: 'mithril-client 0.14.5+bf2724d-untrusted'
  }))
  assert.ok(suffixLookalike.blockers.includes('mithril_client_version'))

  const wrongInstalledPackage = evaluateM1BIndependentHostPreflight(validInput({
    mithrilClientInstalledPackageVersion: '0.14.4-1'
  }))
  assert.ok(wrongInstalledPackage.blockers.includes('mithril_client_installed_package_matches_deb'))

  const unownedBinary = evaluateM1BIndependentHostPreflight(validInput({ mithrilClientBinaryOwnedByPackage: false }))
  assert.ok(unownedBinary.blockers.includes('mithril_client_binary_owned_by_deb_package'))

  const changedBinary = evaluateM1BIndependentHostPreflight(validInput({ mithrilClientBinaryMatchesPackagePayload: false }))
  assert.ok(changedBinary.blockers.includes('mithril_client_binary_matches_deb_payload'))

  const suppliedPackageDigest = 'd'.repeat(64)
  const wrongPackage = evaluateM1BIndependentHostPreflight(validInput({
    outOfBandMithrilClientDebSha256: suppliedPackageDigest
  }))
  assert.ok(wrongPackage.blockers.includes('mithril_client_deb_digest'))
  const serializedWrongPackage = JSON.stringify(wrongPackage)
  assert.equal(serializedWrongPackage.includes(suppliedPackageDigest), false)
  const packageDigestCheck = wrongPackage.checks.find(item => item.id === 'mithril_client_deb_digest')
  assert.equal(packageDigestCheck.observed.separatelySuppliedDigestMatchesPinned, false)
  assert.equal(packageDigestCheck.observed.separatelySuppliedSha256, undefined)

  const wrongKey = evaluateM1BIndependentHostPreflight(validInput({ outOfBandGenesisVkeySha256: 'd'.repeat(64) }))
  assert.ok(wrongKey.blockers.includes('genesis_vkey_digest'))
})

test('rejects Mithril package provenance before executing the selected binary', () => {
  const validPackage = {
    packageName: 'mithril-client-cli',
    packageVersion: '0.14.5+bf2724d-1',
    packageArchitecture: 'amd64',
    installedPackageName: 'mithril-client-cli',
    installedPackageVersion: '0.14.5+bf2724d-1',
    installedPackageArchitecture: 'amd64',
    installedPackageStatus: 'install ok installed',
    binaryOwnedByPackage: true,
    binaryMatchesPackagePayload: true
  }
  assert.equal(isMithrilClientPackageProvenanceValid(validPackage), true)
  for (const field of ['binaryOwnedByPackage', 'binaryMatchesPackagePayload']) {
    assert.equal(isMithrilClientPackageProvenanceValid({ ...validPackage, [field]: false }), false)
  }
  assert.equal(isMithrilClientPackageProvenanceValid({
    ...validPackage,
    packageVersion: '0.14.4-1',
    installedPackageVersion: '0.14.4-1'
  }), false)
  assert.equal(isMithrilClientPackageProvenanceValid({
    ...validPackage,
    installedPackageStatus: 'deinstall ok config-files'
  }), false)

  const source = readFileSync(new URL('./m1bIndependentHostPreflight.mjs', import.meta.url), 'utf8')
  const collect = source.slice(source.indexOf('export function collectM1BIndependentHostPreflight'))
  const provenanceGate = collect.indexOf('if (!isMithrilClientPackageProvenanceValid(mithrilPackage))')
  const versionExecution = collect.indexOf("inspectExecutable(mithrilExecutable, ['--version'])")
  assert.ok(provenanceGate >= 0)
  assert.ok(versionExecution > provenanceGate, 'Mithril must not be executed before provenance is accepted')
})

test('malformed attestation JSON reports a fixed code without private source text', () => {
  const privateMarker = 'PRIVATE-HOST-IDENTIFIER'
  assert.throws(
    () => parseM1BAttestationJson('{"hostId": ' + privateMarker + '}'),
    error => error.code === 'M1B_PREFLIGHT_ATTESTATION_JSON_INVALID' &&
      !String(error.message).includes(privateMarker)
  )
})

test('blocked VKey digest reports do not disclose the supplied out-of-band value', () => {
  const suppliedDigest = 'f'.repeat(64)
  const report = evaluateM1BIndependentHostPreflight(validInput({
    outOfBandGenesisVkeySha256: suppliedDigest
  }))
  const serialized = JSON.stringify(report)
  assert.ok(report.blockers.includes('genesis_vkey_digest'))
  assert.equal(serialized.includes(suppliedDigest), false)
  const digestCheck = report.checks.find(item => item.id === 'genesis_vkey_digest')
  assert.equal(digestCheck.observed.separatelySuppliedDigestMatchesPinned, false)
})

test('requires external host and operator identities to be distinct and independently reviewable', () => {
  const sameHost = evaluateM1BIndependentHostPreflight(validInput({ claimedHostIsDifferent: false }))
  assert.ok(sameHost.blockers.includes('claimed_host_separation'))

  const sameOperator = evaluateM1BIndependentHostPreflight(validInput({ claimedOperatorIsDifferent: false }))
  assert.ok(sameOperator.blockers.includes('claimed_operator_separation'))

  const sameAttester = evaluateM1BIndependentHostPreflight(validInput({ attesterIsIndependent: false }))
  assert.ok(sameAttester.blockers.includes('independent_attester'))

  const noEvidence = evaluateM1BIndependentHostPreflight(validInput({ independenceEvidenceReferencesPresent: false }))
  assert.ok(noEvidence.blockers.includes('independence_evidence_references'))
})

test('requires host-side external key and private attestation protections', () => {
  const keyInCheckout = evaluateM1BIndependentHostPreflight(validInput({ genesisVkeyOutsideCheckout: false }))
  assert.ok(keyInCheckout.blockers.includes('genesis_vkey_outside_checkout'))

  const attestationInCheckout = evaluateM1BIndependentHostPreflight(validInput({ attestationOutsideCheckout: false }))
  assert.ok(attestationInCheckout.blockers.includes('host_attestation_outside_checkout'))

  const publicAttestation = evaluateM1BIndependentHostPreflight(validInput({ attestationPermissionsSecure: false }))
  assert.ok(publicAttestation.blockers.includes('host_attestation_permissions'))
})

test('records unknown or dynamic CPU frequency for manual review instead of inventing a measurement', () => {
  const unknown = evaluateM1BIndependentHostPreflight(validInput({ minimumCpuMHz: null }))
  assert.equal(unknown.status, 'PREFLIGHT_PASS_REQUIRES_EXTERNAL_INDEPENDENCE_REVIEW')
  assert.equal(unknown.observed.minimumReportedCpuMHz, null)
  assert.ok(unknown.reviewItems.some(item => item.id === 'cpu_frequency'))

  const dynamic = evaluateM1BIndependentHostPreflight(validInput({ minimumCpuMHz: 1200 }))
  assert.equal(dynamic.status, 'PREFLIGHT_PASS_REQUIRES_EXTERNAL_INDEPENDENCE_REVIEW')
  assert.ok(dynamic.reviewItems.some(item => item.id === 'cpu_frequency' && item.observed.includes('1200 MHz')))
})

test('accepts 24 GB on OnDisk but never lowers to the unconfirmed 8 GB figure', () => {
  const report = evaluateM1BIndependentHostPreflight(validInput({
    backend: 'OnDisk',
    memoryBytes: 24 * 1024 ** 3
  }))
  assert.equal(report.status, 'PREFLIGHT_PASS_REQUIRES_EXTERNAL_INDEPENDENCE_REVIEW')
  assert.equal(report.profile.ledgerBackend, 'OnDisk')
  assert.ok(report.checks.find(item => item.id === 'memory_24gb').status === 'PASS')
})

test('workflow must be dispatched only from reviewed main and never from a topic branch', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/m1-b-independent-preprod-host-preflight.yml', import.meta.url), 'utf8')
  assert.match(workflow, /workflow_dispatch:/)
  assert.doesNotMatch(workflow, /^\s{2}push:/m)
  assert.match(workflow, /^\s{4}if: github\.event_name == 'workflow_dispatch' && github\.ref == 'refs\/heads\/main'$/m)
  assert.match(workflow, /runs-on: \[self-hosted, linux, x64, m1b-independent-cardano-preprod\]/)
  assert.match(workflow, /permissions:\n  contents: read/)
})


test('validates the installed Mithril executable against the pinned package before executing it', () => {
  const source = readFileSync(new URL('./m1bIndependentHostPreflight.mjs', import.meta.url), 'utf8')
  const collect = source.slice(source.indexOf('export function collectM1BIndependentHostPreflight'))
  const packageInspection = collect.indexOf('const mithrilPackage = inspectMithrilClientPackage')
  const cliExecution = collect.indexOf('const mithril = inspectExecutable(mithrilExecutable')
  assert.ok(packageInspection >= 0)
  assert.ok(cliExecution > packageInspection)
})


test('reads installed Debian package fields independently without fragile delimiter parsing', () => {
  const source = readFileSync(new URL('./m1bIndependentHostPreflight.mjs', import.meta.url), 'utf8')
  assert.ok(source.includes("'dpkg-query-installed-status'"))
  assert.ok(source.includes("'dpkg-query-installed-version'"))
  assert.ok(source.includes("'dpkg-query-installed-architecture'"))
  assert.doesNotMatch(source, /dpkg-query-installed-package'\)\.split\(/)
})


test('pins one private snapshot of the verified Mithril package for metadata and extraction', () => {
  const source = readFileSync(new URL('./m1bIndependentHostPreflight.mjs', import.meta.url), 'utf8')
  const packageInspection = source.slice(source.indexOf('function inspectMithrilClientPackage'))
  const snapshotWrite = packageInspection.indexOf("writeFileSync(packageSnapshotPath, debBytes, { flag: 'wx', mode: 0o600 })")
  const snapshotDigest = packageInspection.indexOf('sha256(readFileSync(packageSnapshotPath))')
  const packageMetadata = packageInspection.indexOf("runRequiredCommand('dpkg-deb', ['--field', packageSnapshotPath, field]")
  const packageExtraction = packageInspection.indexOf("runRequiredCommand('dpkg-deb', ['--extract', packageSnapshotPath, temporaryRoot]")
  const snapshotCleanup = packageInspection.indexOf("rmSync(packageSnapshotRoot, { recursive: true, force: true })")

  assert.ok(snapshotWrite >= 0, 'the verified package bytes must be copied into an exclusively-created private file')
  assert.ok(snapshotDigest > snapshotWrite, 'the copied package must be re-hashed before package tooling')
  assert.ok(packageMetadata > snapshotDigest, 'dpkg-deb metadata must be read from the verified snapshot')
  assert.ok(packageExtraction > packageMetadata, 'dpkg-deb extraction must use the same verified snapshot')
  assert.ok(snapshotCleanup > packageExtraction, 'the private snapshot must be removed after inspection')

  const collect = source.slice(source.indexOf('export function collectM1BIndependentHostPreflight'))
  const originalRead = collect.indexOf('const mithrilClientDebBytes = readFileSync(mithrilDebFile.resolved)')
  const originalDigest = collect.indexOf('const mithrilClientDebSha256 = sha256(mithrilClientDebBytes)')
  const digestGate = collect.indexOf('M1B_PREFLIGHT_MITHRIL_DEB_DIGEST_MISMATCH')
  const snapshotInspection = collect.indexOf('inspectMithrilClientPackage(mithrilClientDebBytes, mithrilClientDebSha256, mithrilExecutable)')

  assert.ok(originalRead >= 0)
  assert.ok(originalDigest > originalRead)
  assert.ok(digestGate > originalDigest, 'the pinned and out-of-band digest gate must precede package inspection')
  assert.ok(snapshotInspection > digestGate)
  assert.doesNotMatch(packageInspection, /--field', debPath|--extract', debPath/,
    'dpkg-deb must not re-open the mutable external pathname')
})


test('probes write access on the exact restore filesystem before measuring capacity', () => {
  const source = readFileSync(new URL('./m1bIndependentHostPreflight.mjs', import.meta.url), 'utf8')
  const collect = source.slice(source.indexOf('export function collectM1BIndependentHostPreflight'))
  const writeProbe = collect.indexOf('const restoreFilesystemWritable = probeRestoreFilesystemWritable(restoreRoot)')
  const capacityProbe = collect.indexOf('const fsInfo = statfsSync(restoreRoot, { bigint: true })')
  const helperStart = source.indexOf('function probeRestoreFilesystemWritable')
  const helper = source.slice(helperStart, source.indexOf('export function collectM1BIndependentHostPreflight'))

  assert.ok(writeProbe >= 0)
  assert.ok(capacityProbe > writeProbe, 'write access must be checked before capacity is reported')
  assert.ok(helper.includes("mkdtempSync(path.join(restoreRoot, '.m1b-preflight-write-'))"))
  assert.ok(helper.includes("writeFileSync(path.join(probeDirectory, 'write-probe')"))
  assert.ok(helper.includes("rmSync(probeDirectory, { recursive: true, force: true })"))
  assert.ok(helper.includes("M1B_PREFLIGHT_RESTORE_ROOT_NOT_WRITABLE"))
})

test('keeps private host values in the protected GitHub Environment and pins actions immutably', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/m1-b-independent-preprod-host-preflight.yml', import.meta.url), 'utf8')
  const preflightStart = workflow.indexOf('      - name: Measure host and validate out-of-repository evidence')
  const boundaryStart = workflow.indexOf('      - name: Assert preflight report authority boundary')
  assert.ok(preflightStart >= 0)
  assert.ok(boundaryStart > preflightStart)
  const preflightStep = workflow.slice(preflightStart, boundaryStart)

  const privateInputs = workflow.split('\n').filter(line => line.trimStart().startsWith('M1B_'))
  assert.equal(privateInputs.length, 7, 'all seven runtime settings must be scoped to the measurement step')
  for (const assignment of privateInputs) {
    assert.ok(preflightStep.includes(assignment), 'runtime settings must exist only in the measurement step')
  }

  const dispatchStart = workflow.indexOf('  workflow_dispatch:')
  const permissionsStart = workflow.indexOf('\npermissions:')
  const dispatchBlock = workflow.slice(dispatchStart, permissionsStart)
  for (const field of [
    'restore_root',
    'host_attestation_path',
    'mithril_client_deb_path',
    'out_of_band_mithril_client_deb_sha256',
    'mithril_vkey_path',
    'out_of_band_genesis_vkey_sha256'
  ]) {
    assert.ok(!dispatchBlock.includes(field + ':'), field + ' must not be stored in the workflow_dispatch event payload')
  }
  assert.ok(dispatchBlock.includes('cardano_backend:'), 'only the non-sensitive backend choice remains a dispatch input')
  assert.ok(workflow.includes('environment: m1b-independent-cardano-preprod'))

  for (const name of [
    'M1B_RESTORE_ROOT',
    'M1B_HOST_ATTESTATION_PATH',
    'M1B_MITHRIL_CLIENT_DEB_PATH',
    'M1B_MITHRIL_CLIENT_DEB_SHA256_OUT_OF_BAND',
    'M1B_MITHRIL_VKEY_PATH',
    'M1B_MITHRIL_VKEY_SHA256_OUT_OF_BAND'
  ]) {
    assert.ok(preflightStep.includes(name + ': ${{ secrets.' + name + ' }}'), name + ' must be read from the protected Environment')
  }
  assert.ok(preflightStep.includes('M1B_CARDANO_BACKEND: ${{ inputs.cardano_backend }}'))
  assert.ok(!workflow.includes('\n    env:'), 'private host settings must not be job-wide')
  assert.equal(workflow.split('persist-credentials: false').length - 1, 2)
  assert.ok(workflow.includes('Assert preflight report authority boundary'))
  assert.ok(workflow.includes('report.authorityBoundary.sourceAuthority !== "NOT_ESTABLISHED"'))

  const actionUseLines = workflow.split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('uses: actions/'))
  assert.equal(actionUseLines.length, 5, 'all external actions must be fixed to reviewed full commit SHAs')
  for (const line of actionUseLines) {
    const reference = line.slice('uses: '.length).split(' # ')[0]
    const versionComment = line.split(' # ')[1]
    const sha = reference.slice(reference.lastIndexOf('@') + 1)
    assert.equal(sha.length, 40, 'action reference must use a full commit SHA')
    assert.ok([...sha].every(character => '0123456789abcdef'.includes(character)), 'action SHA must be hexadecimal')
    assert.ok(versionComment?.startsWith('v'), 'human-readable immutable action version must be documented')
    assert.equal(versionComment.split('.').length, 3, 'action version comment must be exact')
  }

  assert.ok(actionUseLines.some(line => line.includes('actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0')))
  assert.ok(actionUseLines.some(line => line.includes('actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0')))
  assert.ok(actionUseLines.some(line => line.includes('actions/upload-artifact@043fb46d1a93c77aae656e7c1c64a875d1fc6a0a # v7.0.1')))
})

test('hashes the exact Genesis VKey bytes without trimming or re-encoding', () => {
  // Exact bytes from IntersectMBO/mithril at bf2724d8e4f000b01814c84dbceb0ab25dca714c.
  const officialRawKey = Buffer.from(
    '5b3132372c37332c3132342c3136312c362c3133372c3133312c3231332c3230372c3131372c3139382c38352c3137362c3139392c3136322c3234312c36382c3132332c3131392c3134352c31332c3233322c3234332c34392c3232392c322c3234392c3230352c3230352c33392c3233352c34345d',
    'utf8'
  )
  assert.equal(hashGenesisVkeyRawBytes(officialRawKey), M1B_INDEPENDENT_HOST_PROFILE.genesisVerificationKeySha256)
  assert.notEqual(
    hashGenesisVkeyRawBytes(Buffer.concat([officialRawKey, Buffer.from('\n')])),
    M1B_INDEPENDENT_HOST_PROFILE.genesisVerificationKeySha256
  )
  assert.throws(() => hashGenesisVkeyRawBytes(officialRawKey.toString('utf8')),
    error => error.code === 'M1B_PREFLIGHT_GENESIS_VKEY_RAW_BYTES_REQUIRED')

  const source = readFileSync(new URL('./m1bIndependentHostPreflight.mjs', import.meta.url), 'utf8')
  const collect = source.slice(source.indexOf('export function collectM1BIndependentHostPreflight'))
  assert.ok(collect.includes('const keyBytes = readFileSync(keyFile.resolved)'))
  assert.ok(collect.includes('hashGenesisVkeyRawBytes(keyBytes)'))
  assert.doesNotMatch(collect, /readFileSync\(keyFile\.resolved,\s*['"]utf8['"]\).*trim\(\)/)
})

test('uses the effective UID for the non-root boundary and private-file ownership', () => {
  const source = readFileSync(new URL('./m1bIndependentHostPreflight.mjs', import.meta.url), 'utf8')
  const collect = source.slice(source.indexOf('export function collectM1BIndependentHostPreflight'))
  const externalFileCheck = source.slice(source.indexOf('function inspectExternalFile'), source.indexOf('export function parseM1BAttestationJson'))
  assert.match(collect, /typeof process\.geteuid !== 'function' \|\| process\.geteuid\(\) === 0/)
  assert.match(collect, /euid: process\.geteuid\(\)/)
  assert.match(collect, /attestationStat\.uid !== process\.geteuid\(\)/)
  assert.match(externalFileCheck, /linkInfo\.uid !== process\.geteuid\(\)/)
  assert.doesNotMatch(collect, /process\.getuid\(\) === 0/)
})

test('does not claim attestation freshness before owner policy is ratified', () => {
  const report = evaluateM1BIndependentHostPreflight(validInput())
  const item = report.reviewItems.find(entry => entry.id === 'attestation_freshness_policy')
  assert.ok(item)
  assert.equal(item.status, 'OWNER_POLICY_REQUIRED')
  assert.equal(item.observed.issuedAt, '2026-12-21T17:00:00.000Z')
  assert.equal(report.observed.attestationFreshness, 'NOT_ESTABLISHED')
  assert.match(item.requirement, /maximum attestation age/i)
  assert.match(item.requirement, /future clock skew/i)
})

test('does not claim a dedicated restore volume before owner policy is ratified', () => {
  const report = evaluateM1BIndependentHostPreflight(validInput())
  const item = report.reviewItems.find(entry => entry.id === 'restore_volume_identity_policy')
  assert.ok(item)
  assert.equal(item.status, 'OWNER_POLICY_REQUIRED')
  assert.equal(item.observed.mountOrDeviceIdentity, 'NOT_COLLECTED')
  assert.equal(report.observed.restoreFilesystemIdentity, 'NOT_CHECKED')
  assert.match(item.requirement, /distinct approved mount\/device/i)
})
