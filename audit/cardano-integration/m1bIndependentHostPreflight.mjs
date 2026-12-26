import { createHash } from 'node:crypto'
import { accessSync, constants, existsSync, lstatSync, mkdtempSync, readFileSync, realpathSync, rmSync, statfsSync, writeFileSync } from 'node:fs'
import { cpus, release, tmpdir, totalmem } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const M1B_INDEPENDENT_HOST_PROFILE = Object.freeze({
  cardanoNodeMinimum: '11.2.4',
  mithrilClientVersion: '0.14.5+bf2724d',
  mithrilClientDebPackageName: 'mithril-client-cli',
  mithrilClientDebSha256: 'd2235cfcb7fa349ded7f33fafa26edf21b3ef735e7f359d87da63e8633424133',
  genesisVerificationKeySha256: '90da9b6ce771e659b7e3386205a33a4f322cf89d0cb2e00d0a4870a78dcb88df',
  minimumCpuCores: 2,
  minimumCpuMHz: 1600,
  minimumMemoryBytes: 24_000_000_000,
  minimumFreeDiskBytes: 300_000_000_000,
  recommendedFreeDiskBytes: 350_000_000_000,
  network: 'preprod',
  networkMagic: 1
})


function fail(code, message = code) {
  throw Object.assign(new Error(message), { code })
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex')
}

export function hashGenesisVkeyRawBytes(keyBytes) {
  if (!Buffer.isBuffer(keyBytes)) fail('M1B_PREFLIGHT_GENESIS_VKEY_RAW_BYTES_REQUIRED')
  return sha256(keyBytes)
}

function inside(parent, candidate) {
  const relative = path.relative(parent, candidate)
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
}

function parseVersion(value, label) {
  const match = String(value).match(/(?:^|\s)(\d+)\.(\d+)\.(\d+)(?:\s|$|\+)/)
  if (!match) fail('M1B_PREFLIGHT_VERSION_UNPARSEABLE:' + label)
  return match.slice(1).map(Number)
}

function compareVersions(left, right) {
  for (let index = 0; index < 3; index += 1) {
    if (left[index] !== right[index]) return left[index] - right[index]
  }
  return 0
}

function mithrilPackageIdentityMatchesDeb(input) {
  const packageVersionPrefix = M1B_INDEPENDENT_HOST_PROFILE.mithrilClientVersion + '-'
  const debPackageVersionMatchesCli = typeof input.packageVersion === 'string' &&
    (input.packageVersion === M1B_INDEPENDENT_HOST_PROFILE.mithrilClientVersion ||
      input.packageVersion.startsWith(packageVersionPrefix))
  return input.packageName === M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebPackageName &&
    input.installedPackageName === input.packageName &&
    input.installedPackageStatus === 'install ok installed' &&
    input.installedPackageVersion === input.packageVersion &&
    input.packageArchitecture === 'amd64' &&
    input.installedPackageArchitecture === input.packageArchitecture &&
    debPackageVersionMatchesCli
}

export function isMithrilClientPackageProvenanceValid(input) {
  return Boolean(input && typeof input === 'object' &&
    mithrilPackageIdentityMatchesDeb(input) &&
    input.binaryOwnedByPackage === true &&
    input.binaryMatchesPackagePayload === true)
}

function addCheck(checks, id, passed, observed, requirement) {
  checks.push({ id, status: passed ? 'PASS' : 'BLOCKED', observed, requirement })
}

export function evaluateM1BIndependentHostPreflight(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    fail('M1B_PREFLIGHT_INPUT_INVALID')
  }

  const checks = []
  const reviewItems = []
  const blockers = []
  const check = (id, passed, observed, requirement) => {
    addCheck(checks, id, passed, observed, requirement)
    if (!passed) blockers.push(id)
  }

  // The owner has not ratified either policy. Keep both gaps explicit in every report;
  // a preflight PASS must not be interpreted as freshness or dedicated-volume proof.
  reviewItems.push({
    id: 'attestation_freshness_policy',
    status: 'OWNER_POLICY_REQUIRED',
    observed: {
      issuedAt: input.attestationIssuedAt ?? null,
      freshness: 'NOT_EVALUATED'
    },
    requirement: 'The owner must ratify maximum attestation age and allowed future clock skew. No freshness claim is made until then.'
  })
  reviewItems.push({
    id: 'restore_volume_identity_policy',
    status: 'OWNER_POLICY_REQUIRED',
    observed: { mountOrDeviceIdentity: 'NOT_COLLECTED' },
    requirement: 'The owner must decide whether a distinct approved mount/device is required. This preflight checks backing-filesystem capacity and writability only.'
  })

  check('linux_x64', input.platform === 'linux' && input.arch === 'x64',
    `${input.platform}/${input.arch}`, 'Linux x86_64')
  check('non_root_execution', input.euid !== 0,
    input.euid === 0 ? 'root' : 'non-root', 'Run the node as a dedicated non-root user')
  check('cpu_core_count', Number.isInteger(input.cpuCount) && input.cpuCount >= M1B_INDEPENDENT_HOST_PROFILE.minimumCpuCores,
    input.cpuCount, `>= ${M1B_INDEPENDENT_HOST_PROFILE.minimumCpuCores} logical CPU cores`)
  if (Number.isFinite(input.minimumCpuMHz) && input.minimumCpuMHz >= M1B_INDEPENDENT_HOST_PROFILE.minimumCpuMHz) {
    check('cpu_frequency_observation', true, input.minimumCpuMHz,
      `Observed >= ${M1B_INDEPENDENT_HOST_PROFILE.minimumCpuMHz} MHz; confirm the host's rated/base specification during independent review`)
  } else {
    reviewItems.push({
      id: 'cpu_frequency',
      status: 'MANUAL_EVIDENCE_REQUIRED',
      observed: Number.isFinite(input.minimumCpuMHz)
        ? `Runtime frequency sample ${input.minimumCpuMHz} MHz; dynamic clocking may affect this reading`
        : 'OS did not expose a reliable per-core frequency',
      requirement: `Confirm >= ${M1B_INDEPENDENT_HOST_PROFILE.minimumCpuMHz} MHz from the host provider specification or physical hardware` 
    })
  }
  check('host_not_containerized', input.containerized !== true,
    input.containerized === true ? 'container or VM container marker detected' : 'no known container marker detected',
    'Run the independent node directly on the separately controlled Linux host, not inside a container')

  check('memory_24gb', Number.isFinite(input.memoryBytes) && input.memoryBytes >= M1B_INDEPENDENT_HOST_PROFILE.minimumMemoryBytes,
    input.memoryBytes, '>= 24,000,000,000 bytes RAM. The upstream 8 GB OnDisk figure remains pending confirmation and is not accepted as a reduced threshold.')
  check('restore_disk_free', Number.isFinite(input.freeDiskBytes) && input.freeDiskBytes >= M1B_INDEPENDENT_HOST_PROFILE.minimumFreeDiskBytes,
    input.freeDiskBytes, '>= 300,000,000,000 bytes free on the filesystem backing the restore directory; mount/device identity is not checked')
  check('restore_filesystem_writable', input.restoreFilesystemWritable === true,
    input.restoreFilesystemWritable, 'The runner identity must be able to create and remove files on the actual restore filesystem')
  if (Number.isFinite(input.freeDiskBytes) && input.freeDiskBytes < M1B_INDEPENDENT_HOST_PROFILE.recommendedFreeDiskBytes) {
    reviewItems.push({
      id: 'recommended_disk_headroom',
      status: 'BELOW_RECOMMENDED',
      observed: input.freeDiskBytes,
      requirement: '350,000,000,000 bytes free is recommended for future growth'
    })
  }

  let cardanoVersionOk = false
  try {
    cardanoVersionOk = compareVersions(parseVersion(input.cardanoNodeVersion, 'cardano-node'), [11, 2, 4]) >= 0
  } catch {}
  check('cardano_node_version', cardanoVersionOk, input.cardanoNodeVersion,
    `cardano-node >= ${M1B_INDEPENDENT_HOST_PROFILE.cardanoNodeMinimum}`)
  const mithrilVersionMatch = typeof input.mithrilClientVersion === 'string'
    ? /(?:^|\s)mithril-client\s+([^\s]+)/.exec(input.mithrilClientVersion.trim())
    : null
  check('mithril_client_version', mithrilVersionMatch?.[1] === M1B_INDEPENDENT_HOST_PROFILE.mithrilClientVersion,
    input.mithrilClientVersion, 'Exact CLI version token ' + M1B_INDEPENDENT_HOST_PROFILE.mithrilClientVersion)

  const installedPackageMatchesDeb = mithrilPackageIdentityMatchesDeb({
    packageName: input.mithrilClientDebPackageName,
    packageVersion: input.mithrilClientDebPackageVersion,
    packageArchitecture: input.mithrilClientDebPackageArchitecture,
    installedPackageName: input.mithrilClientInstalledPackageName,
    installedPackageVersion: input.mithrilClientInstalledPackageVersion,
    installedPackageArchitecture: input.mithrilClientInstalledPackageArchitecture,
    installedPackageStatus: input.mithrilClientInstalledPackageStatus
  })
  check('mithril_client_installed_package_matches_deb', installedPackageMatchesDeb,
    {
      debPackageName: input.mithrilClientDebPackageName,
      debPackageVersion: input.mithrilClientDebPackageVersion,
      debPackageArchitecture: input.mithrilClientDebPackageArchitecture,
      installedPackageName: input.mithrilClientInstalledPackageName,
      installedPackageVersion: input.mithrilClientInstalledPackageVersion,
      installedPackageArchitecture: input.mithrilClientInstalledPackageArchitecture,
      installedPackageStatus: input.mithrilClientInstalledPackageStatus
    }, 'The installed amd64 Debian package name/version/architecture/status must exactly match the retained pinned .deb')
  check('mithril_client_binary_owned_by_deb_package', input.mithrilClientBinaryOwnedByPackage === true,
    input.mithrilClientBinaryOwnedByPackage, 'dpkg-query must identify the pinned .deb package as owner of the resolved executable')
  check('mithril_client_binary_matches_deb_payload', input.mithrilClientBinaryMatchesPackagePayload === true,
    input.mithrilClientBinaryMatchesPackagePayload, 'The resolved installed executable bytes must equal the executable extracted from the retained pinned .deb')

  check('mithril_client_deb_digest', input.mithrilClientDebSha256 === M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebSha256 &&
    input.outOfBandMithrilClientDebSha256 === M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebSha256,
    {
      observedSha256: input.mithrilClientDebSha256,
      separatelySuppliedDigestMatchesPinned: input.outOfBandMithrilClientDebSha256 === M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebSha256
    },
    'The retained official Mithril Debian package and separately supplied out-of-band digest must match the pinned release package')

  check('genesis_vkey_digest', input.genesisVkeySha256 === M1B_INDEPENDENT_HOST_PROFILE.genesisVerificationKeySha256 &&
    input.outOfBandGenesisVkeySha256 === M1B_INDEPENDENT_HOST_PROFILE.genesisVerificationKeySha256,
    {
      observedSha256: input.genesisVkeySha256,
      separatelySuppliedDigestMatchesPinned: input.outOfBandGenesisVkeySha256 === M1B_INDEPENDENT_HOST_PROFILE.genesisVerificationKeySha256
    },
    'The VKey file SHA-256 and separately supplied out-of-band digest must both match the approved release-preprod key')
  check('genesis_vkey_outside_checkout', input.genesisVkeyOutsideCheckout === true,
    input.genesisVkeyOutsideCheckout, 'The independently obtained VKey file must resolve outside the repository checkout')
  check('host_attestation_outside_checkout', input.attestationOutsideCheckout === true,
    input.attestationOutsideCheckout, 'The host/operator attestation file must resolve outside the repository checkout')
  check('host_attestation_permissions', input.attestationPermissionsSecure === true,
    input.attestationPermissionsSecure, 'Attestation file must be owned by the executing user and have mode 0600')
  check('host_attestation_schema', input.attestationSchemaValid === true,
    input.attestationSchemaValid, 'A complete, schema-valid host/operator attestation is required')
  check('claimed_host_separation', input.claimedHostIsDifferent === true,
    input.claimedHostIsDifferent, 'The attested host identifier must differ from the candidate source host identifier')
  check('claimed_operator_separation', input.claimedOperatorIsDifferent === true,
    input.claimedOperatorIsDifferent, 'The attested node operator identifier must differ from the candidate source operator identifier')
  check('independent_attester', input.attesterIsIndependent === true,
    input.attesterIsIndependent, 'The attester must differ from both the independent node operator and candidate source operator')
  check('independence_evidence_references', input.independenceEvidenceReferencesPresent === true,
    input.independenceEvidenceReferencesPresent, 'Control-plane ownership and operator-separation evidence references are required')

  const runnerIsGitHubHosted = input.githubActions === true && input.runnerEnvironment !== 'self-hosted'
  check('runner_not_github_hosted', !runnerIsGitHubHosted,
    input.githubActions ? input.runnerEnvironment : 'not running in GitHub Actions',
    'Do not use a GitHub-hosted runner as the independent reference host')

  if (input.backend !== 'InMemory' && input.backend !== 'OnDisk') {
    check('ledger_backend', false, input.backend, 'Set backend to InMemory or OnDisk')
  } else {
    check('ledger_backend', true, input.backend, 'InMemory or OnDisk; memory floor remains 24 GB')
  }

  const status = blockers.length === 0 ? 'PREFLIGHT_PASS_REQUIRES_EXTERNAL_INDEPENDENCE_REVIEW' : 'BLOCKED'
  return Object.freeze({
    schema: 'immortal-m1-b-independent-host-preflight-v1',
    status,
    code: blockers.length === 0
      ? 'M1B_HOST_CAPACITY_AND_ATTESTATION_PREFLIGHT_PASS'
      : 'M1B_HOST_PREFLIGHT_BLOCKED',
    createdAt: input.createdAt ?? new Date().toISOString(),
    profile: {
      network: M1B_INDEPENDENT_HOST_PROFILE.network,
      networkMagic: M1B_INDEPENDENT_HOST_PROFILE.networkMagic,
      cardanoNodeMinimum: M1B_INDEPENDENT_HOST_PROFILE.cardanoNodeMinimum,
      mithrilClientVersion: M1B_INDEPENDENT_HOST_PROFILE.mithrilClientVersion,
      minimumMemoryBytes: M1B_INDEPENDENT_HOST_PROFILE.minimumMemoryBytes,
      minimumFreeDiskBytes: M1B_INDEPENDENT_HOST_PROFILE.minimumFreeDiskBytes,
      recommendedFreeDiskBytes: M1B_INDEPENDENT_HOST_PROFILE.recommendedFreeDiskBytes,
      ledgerBackend: input.backend
    },
    observed: {
      platform: input.platform,
      architecture: input.arch,
      kernelRelease: input.kernelRelease,
      containerized: input.containerized === true,
      logicalCpuCount: input.cpuCount,
      minimumReportedCpuMHz: Number.isFinite(input.minimumCpuMHz) ? input.minimumCpuMHz : null,
      totalMemoryBytes: input.memoryBytes,
      restoreFilesystemFreeBytes: input.freeDiskBytes,
      restoreFilesystemWritable: input.restoreFilesystemWritable === true,
      restoreFilesystemIdentity: 'NOT_CHECKED',
      cardanoNodeVersion: input.cardanoNodeVersion,
      cardanoNodeBinarySha256: input.cardanoNodeBinarySha256,
      mithrilClientVersion: input.mithrilClientVersion,
      mithrilClientBinarySha256: input.mithrilClientBinarySha256,
      mithrilClientDebPackageName: input.mithrilClientDebPackageName,
      mithrilClientDebPackageVersion: input.mithrilClientDebPackageVersion,
      mithrilClientDebPackageArchitecture: input.mithrilClientDebPackageArchitecture,
      mithrilClientInstalledPackageName: input.mithrilClientInstalledPackageName,
      mithrilClientInstalledPackageVersion: input.mithrilClientInstalledPackageVersion,
      mithrilClientInstalledPackageArchitecture: input.mithrilClientInstalledPackageArchitecture,
      mithrilClientInstalledPackageStatus: input.mithrilClientInstalledPackageStatus,
      mithrilClientBinaryOwnedByPackage: input.mithrilClientBinaryOwnedByPackage === true,
      mithrilClientBinaryMatchesPackagePayload: input.mithrilClientBinaryMatchesPackagePayload === true,
      mithrilClientDebSha256: input.mithrilClientDebSha256,
      genesisVkeySha256: input.genesisVkeySha256,
      hostAttestationIssuedAt: input.attestationIssuedAt ?? null,
      attestationFreshness: 'NOT_ESTABLISHED',
      genesisVkeyPathOutsideCheckout: input.genesisVkeyOutsideCheckout,
      hostAttestationSha256: input.hostAttestationSha256,
      hostAttestationPathOutsideCheckout: input.attestationOutsideCheckout,
      hostAttestationPermissionsSecure: input.attestationPermissionsSecure,
      hostAndOperatorIdentifiersDifferByAttestation: input.claimedHostIsDifferent === true && input.claimedOperatorIsDifferent === true,
      attesterIsIndependentByAttestation: input.attesterIsIndependent === true,
      independenceEvidenceReferencesPresent: input.independenceEvidenceReferencesPresent === true,
      runnerEnvironment: input.githubActions ? input.runnerEnvironment : 'standalone'
    },
    checks,
    blockers,
    reviewItems,
    authorityBoundary: {
      restorePerformed: false,
      sourceAuthority: 'NOT_ESTABLISHED',
      hostOperatorIndependence: 'NOT_ESTABLISHED',
      fullDatabaseRestored: false,
      ledgerStateReconstructed: false,
      fullUtxoCompleteness: 'NOT_ESTABLISHED',
      ancillaryFilesIncluded: false,
      productionBootstrapQualified: false,
      note: 'This is a host-capacity and evidence-presence preflight only. The attestation claims require independent review; this report cannot establish operator/host independence or authorize source authority.'
    }
  })
}


function detectContainerized() {
  const indicators = ['/.dockerenv', '/run/.containerenv']
  if (indicators.some(file => existsSync(file))) return true
  for (const file of ['/proc/1/cgroup', '/proc/self/mountinfo']) {
    try {
      const content = readFileSync(file, 'utf8')
      if (/(docker|containerd|kubepods|podman|lxc)/i.test(content)) return true
    } catch {}
  }
  return false
}

function resolveExecutable(command) {
  const candidates = path.isAbsolute(command)
    ? [command]
    : String(process.env.PATH ?? '').split(path.delimiter).map(dir => path.join(dir, command))
  for (const candidate of candidates) {
    try {
      accessSync(candidate, constants.X_OK)
      return realpathSync(candidate)
    } catch {}
  }
  fail('M1B_PREFLIGHT_EXECUTABLE_NOT_FOUND:' + path.basename(command))
}

function inspectExecutable(command, args) {
  const executable = resolveExecutable(command)
  const result = spawnSync(executable, args, { encoding: 'utf8', timeout: 15_000 })
  if (result.error || result.status !== 0) {
    fail('M1B_PREFLIGHT_VERSION_COMMAND_FAILED:' + path.basename(command),
      String(result.error?.message ?? result.stderr ?? `exit ${result.status}`))
  }
  return {
    path: executable,
    basename: path.basename(executable),
    sha256: sha256(readFileSync(executable)),
    version: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().replace(/\s+/g, ' ')
  }
}


function runRequiredCommand(command, args, label) {
  const result = spawnSync(command, args, { encoding: 'utf8', timeout: 30_000 })
  if (result.error || result.status !== 0) {
    fail('M1B_PREFLIGHT_PACKAGE_PROVENANCE_COMMAND_FAILED:' + label,
      String(result.error?.message ?? result.stderr ?? ('exit ' + result.status)))
  }
  return (String(result.stdout ?? '') + String(result.stderr ?? '')).trim()
}

function inspectMithrilClientPackage(debBytes, expectedDebSha256, installedExecutable) {
  const packageSnapshotRoot = mkdtempSync(path.join(tmpdir(), 'm1b-mithril-package-'))
  const packageSnapshotPath = path.join(packageSnapshotRoot, 'mithril-client.deb')
  let temporaryRoot
  try {
    // All dpkg-deb operations use this private snapshot, never the mutable external pathname.
    writeFileSync(packageSnapshotPath, debBytes, { flag: 'wx', mode: 0o600 })
    const snapshotSha256 = sha256(readFileSync(packageSnapshotPath))
    if (snapshotSha256 !== expectedDebSha256) {
      fail('M1B_PREFLIGHT_MITHRIL_DEB_SNAPSHOT_DIGEST_MISMATCH')
    }

    const fields = ['Package', 'Version', 'Architecture']
    const debMetadata = Object.fromEntries(fields.map(field => [
      field,
      runRequiredCommand('dpkg-deb', ['--field', packageSnapshotPath, field], 'dpkg-deb-' + field)
    ]))
    const packageName = debMetadata.Package
    const packageVersion = debMetadata.Version
    const packageArchitecture = debMetadata.Architecture
    if (!packageName || !packageVersion || !packageArchitecture) {
      fail('M1B_PREFLIGHT_MITHRIL_DEB_CONTROL_METADATA_INVALID')
    }
    const dollar = String.fromCharCode(36)
    const installedStatus = runRequiredCommand('dpkg-query', [
      '--show', '--showformat=' + dollar + '{Status}', packageName
    ], 'dpkg-query-installed-status')
    const installedVersion = runRequiredCommand('dpkg-query', [
      '--show', '--showformat=' + dollar + '{Version}', packageName
    ], 'dpkg-query-installed-version')
    const installedArchitecture = runRequiredCommand('dpkg-query', [
      '--show', '--showformat=' + dollar + '{Architecture}', packageName
    ], 'dpkg-query-installed-architecture')
    const ownershipOutput = runRequiredCommand('dpkg-query', ['--search', installedExecutable], 'dpkg-query-binary-owner')
    const owners = ownershipOutput.split(/\r?\n/).map(line => {
      const match = /^([^:]+)(?::[^:]+)?:\s+/.exec(line)
      return match?.[1]
    }).filter(Boolean)

    temporaryRoot = mkdtempSync(path.join(tmpdir(), 'm1b-mithril-deb-'))
    runRequiredCommand('dpkg-deb', ['--extract', packageSnapshotPath, temporaryRoot], 'dpkg-deb-extract')
    const relativeExecutable = installedExecutable.replace(/^\/+/, '')
    const packageExecutable = path.join(temporaryRoot, relativeExecutable)
    if (!existsSync(packageExecutable)) fail('M1B_PREFLIGHT_MITHRIL_BINARY_MISSING_FROM_PINNED_DEB')
    const extractedExecutable = realpathSync(packageExecutable)
    if (!inside(temporaryRoot, extractedExecutable)) fail('M1B_PREFLIGHT_MITHRIL_DEB_EXECUTABLE_ESCAPES_EXTRACTION')
    const binaryMatchesPackagePayload = sha256(readFileSync(installedExecutable)) === sha256(readFileSync(extractedExecutable))

    return {
      packageName,
      packageVersion,
      packageArchitecture,
      installedPackageName: packageName,
      installedPackageVersion: installedVersion,
      installedPackageArchitecture: installedArchitecture,
      installedPackageStatus: installedStatus,
      binaryOwnedByPackage: owners.includes(packageName),
      binaryMatchesPackagePayload
    }
  } finally {
    if (temporaryRoot) rmSync(temporaryRoot, { recursive: true, force: true })
    rmSync(packageSnapshotRoot, { recursive: true, force: true })
  }
}

function inspectExternalFile(filePath, repoRoot, modePolicy) {
  if (!path.isAbsolute(filePath)) fail('M1B_PREFLIGHT_EXTERNAL_PATH_MUST_BE_ABSOLUTE')
  const linkInfo = lstatSync(filePath)
  if (linkInfo.isSymbolicLink() || !linkInfo.isFile()) fail('M1B_PREFLIGHT_EXTERNAL_FILE_TYPE_INVALID')
  const resolved = realpathSync(filePath)
  if (inside(repoRoot, resolved)) fail('M1B_PREFLIGHT_EXTERNAL_FILE_INSIDE_CHECKOUT')
  if (modePolicy === 'private' && ((linkInfo.mode & 0o777) & 0o077) !== 0) {
    fail('M1B_PREFLIGHT_PRIVATE_FILE_MODE_INVALID')
  }
  if (modePolicy === 'nonwritable' && ((linkInfo.mode & 0o777) & 0o022) !== 0) {
    fail('M1B_PREFLIGHT_FILE_WRITABLE_BY_GROUP_OR_OTHER')
  }
  if (typeof process.getuid === 'function' && typeof process.geteuid !== 'function' || linkInfo.uid !== process.geteuid()) {
    fail('M1B_PREFLIGHT_EXTERNAL_FILE_OWNER_MISMATCH')
  }
  return { resolved, mode: (linkInfo.mode & 0o777).toString(8).padStart(3, '0') }
}

export function parseM1BAttestationJson(attestationText) {
  try {
    return JSON.parse(attestationText)
  } catch {
    fail('M1B_PREFLIGHT_ATTESTATION_JSON_INVALID')
  }
}

function validateAttestation(value) {
  const required = [
    'schema', 'hostId', 'providerOrPhysicalHost', 'regionOrSite', 'osImage',
    'nodeOperatorId', 'candidateSourceHostId', 'candidateSourceOperatorId',
    'controlPlaneOwnershipEvidenceRef', 'operatorSeparationEvidenceRef',
    'genesisVerificationKeySourceRef', 'attestedBy', 'issuedAt'
  ]
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { valid: false }
  if (value.schema !== 'immortal-m1-b-independent-host-attestation-v1') return { valid: false }
  if (required.some(key => typeof value[key] !== 'string' || value[key].trim() === '')) return { valid: false }
  if (!Number.isFinite(Date.parse(value.issuedAt))) return { valid: false }
  if (!/^https:\/\//.test(value.controlPlaneOwnershipEvidenceRef) ||
      !/^https:\/\//.test(value.operatorSeparationEvidenceRef) ||
      !/^https:\/\//.test(value.genesisVerificationKeySourceRef)) return { valid: false }
  return {
    valid: true,
    issuedAt: value.issuedAt,
    hostIsDifferent: value.hostId !== value.candidateSourceHostId,
    operatorIsDifferent: value.nodeOperatorId !== value.candidateSourceOperatorId,
    attesterIsIndependent: value.attestedBy !== value.nodeOperatorId && value.attestedBy !== value.candidateSourceOperatorId,
    evidenceReferencesPresent: true
  }
}

function probeRestoreFilesystemWritable(restoreRoot) {
  let probeDirectory
  try {
    probeDirectory = mkdtempSync(path.join(restoreRoot, '.m1b-preflight-write-'))
    writeFileSync(path.join(probeDirectory, 'write-probe'), 'm1b-preflight-write-probe', {
      flag: 'wx',
      mode: 0o600
    })
  } catch (error) {
    fail('M1B_PREFLIGHT_RESTORE_ROOT_NOT_WRITABLE',
      String(error.message ?? error))
  } finally {
    if (probeDirectory) rmSync(probeDirectory, { recursive: true, force: true })
  }
  return true
}


export function collectM1BIndependentHostPreflight(env = process.env) {
  if (process.platform !== 'linux') fail('M1B_PREFLIGHT_LINUX_REQUIRED')
  if (process.arch !== 'x64') fail('M1B_PREFLIGHT_X64_REQUIRED')
  if (typeof process.geteuid !== 'function' || process.geteuid() === 0) fail('M1B_PREFLIGHT_NON_ROOT_REQUIRED')

  const repoRoot = realpathSync(env.GITHUB_WORKSPACE || process.cwd())
  const restoreRootInput = env.M1B_RESTORE_ROOT
  if (!restoreRootInput || !path.isAbsolute(restoreRootInput)) fail('M1B_PREFLIGHT_RESTORE_ROOT_ABSOLUTE_REQUIRED')
  const restoreRootLinkInfo = lstatSync(restoreRootInput)
  if (restoreRootLinkInfo.isSymbolicLink() || !restoreRootLinkInfo.isDirectory()) {
    fail('M1B_PREFLIGHT_RESTORE_ROOT_MUST_BE_A_REAL_DIRECTORY')
  }
  const restoreRoot = realpathSync(restoreRootInput)
  if (inside(repoRoot, restoreRoot)) fail('M1B_PREFLIGHT_RESTORE_ROOT_MUST_BE_OUTSIDE_CHECKOUT')
  const restoreFilesystemWritable = probeRestoreFilesystemWritable(restoreRoot)
  const fsInfo = statfsSync(restoreRoot, { bigint: true })
  const freeDiskBytes = Number(fsInfo.bavail * fsInfo.bsize)

  const mithrilDebFile = inspectExternalFile(env.M1B_MITHRIL_CLIENT_DEB_PATH || '', repoRoot, 'nonwritable')
  const mithrilClientDebBytes = readFileSync(mithrilDebFile.resolved)
  const mithrilClientDebSha256 = sha256(mithrilClientDebBytes)
  const outOfBandMithrilClientDebSha256 = String(env.M1B_MITHRIL_CLIENT_DEB_SHA256_OUT_OF_BAND || '').trim().toLowerCase()
  if (mithrilClientDebSha256 !== M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebSha256 ||
      outOfBandMithrilClientDebSha256 !== M1B_INDEPENDENT_HOST_PROFILE.mithrilClientDebSha256) {
    fail('M1B_PREFLIGHT_MITHRIL_DEB_DIGEST_MISMATCH')
  }

  const keyFile = inspectExternalFile(env.M1B_MITHRIL_VKEY_PATH || '', repoRoot, 'nonwritable')
  const keyBytes = readFileSync(keyFile.resolved)
  const genesisVkeySha256 = hashGenesisVkeyRawBytes(keyBytes)
  const outOfBandGenesisVkeySha256 = String(env.M1B_MITHRIL_VKEY_SHA256_OUT_OF_BAND || '').trim().toLowerCase()
  const attestationFile = inspectExternalFile(env.M1B_HOST_ATTESTATION_PATH || '', repoRoot, 'private')
  const attestationText = readFileSync(attestationFile.resolved, 'utf8')
  const attestation = validateAttestation(parseM1BAttestationJson(attestationText))
  const attestationStat = lstatSync(attestationFile.resolved)
  if (attestationStat.uid !== process.geteuid()) fail('M1B_PREFLIGHT_ATTESTATION_OWNER_MISMATCH')

  const cardano = inspectExecutable(env.CARDANO_NODE_BIN || 'cardano-node', ['--version'])
  const mithrilExecutable = resolveExecutable(env.MITHRIL_CLIENT_BIN || 'mithril-client')
  const mithrilPackage = inspectMithrilClientPackage(mithrilClientDebBytes, mithrilClientDebSha256, mithrilExecutable)
  if (!isMithrilClientPackageProvenanceValid(mithrilPackage)) {
    fail('M1B_PREFLIGHT_MITHRIL_PACKAGE_PROVENANCE_REJECTED')
  }
  const mithril = inspectExecutable(mithrilExecutable, ['--version'])
  const cpu = cpus()
  const frequencies = cpu.map(core => core.speed).filter(value => Number.isFinite(value) && value > 0)

  return evaluateM1BIndependentHostPreflight({
    platform: process.platform,
    arch: process.arch,
    euid: process.geteuid(),
    kernelRelease: release(),
    containerized: detectContainerized(),
    cpuCount: cpu.length,
    minimumCpuMHz: frequencies.length === cpu.length ? Math.min(...frequencies) : null,
    memoryBytes: totalmem(),
    freeDiskBytes,
    restoreFilesystemWritable,
    cardanoNodeVersion: cardano.version,
    cardanoNodeBinarySha256: cardano.sha256,
    mithrilClientVersion: mithril.version,
    mithrilClientBinarySha256: mithril.sha256,
    mithrilClientDebPackageName: mithrilPackage.packageName,
    mithrilClientDebPackageVersion: mithrilPackage.packageVersion,
    mithrilClientDebPackageArchitecture: mithrilPackage.packageArchitecture,
    mithrilClientInstalledPackageName: mithrilPackage.installedPackageName,
    mithrilClientInstalledPackageVersion: mithrilPackage.installedPackageVersion,
    mithrilClientInstalledPackageArchitecture: mithrilPackage.installedPackageArchitecture,
    mithrilClientInstalledPackageStatus: mithrilPackage.installedPackageStatus,
    mithrilClientBinaryOwnedByPackage: mithrilPackage.binaryOwnedByPackage,
    mithrilClientBinaryMatchesPackagePayload: mithrilPackage.binaryMatchesPackagePayload,
    mithrilClientDebSha256,
    outOfBandMithrilClientDebSha256,
    genesisVkeySha256,
    outOfBandGenesisVkeySha256,
    attestationIssuedAt: attestation.issuedAt ?? null,
    genesisVkeyOutsideCheckout: true,
    attestationOutsideCheckout: true,
    attestationPermissionsSecure: (attestationStat.mode & 0o777) === 0o600,
    attestationSchemaValid: attestation.valid,
    claimedHostIsDifferent: attestation.hostIsDifferent,
    claimedOperatorIsDifferent: attestation.operatorIsDifferent,
    attesterIsIndependent: attestation.attesterIsIndependent,
    independenceEvidenceReferencesPresent: attestation.evidenceReferencesPresent,
    hostAttestationSha256: sha256(Buffer.from(attestationText, 'utf8')),
    githubActions: env.GITHUB_ACTIONS === 'true',
    runnerEnvironment: env.RUNNER_ENVIRONMENT || 'unknown',
    backend: env.M1B_CARDANO_BACKEND || 'InMemory',
    createdAt: new Date().toISOString()
  })
}

function main() {
  const args = process.argv.slice(2)
  const outputIndex = args.indexOf('--output')
  const outputPath = outputIndex >= 0 ? args[outputIndex + 1] : 'm1-b-independent-host-preflight.json'
  if (!outputPath || outputPath.startsWith('--')) fail('M1B_PREFLIGHT_OUTPUT_PATH_REQUIRED')

  const report = collectM1BIndependentHostPreflight()
  const resolvedOutput = path.resolve(outputPath)
  writeFileSync(resolvedOutput, JSON.stringify(report, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
  process.stdout.write(JSON.stringify(report, null, 2) + '\n')
  if (report.status !== 'PREFLIGHT_PASS_REQUIRES_EXTERNAL_INDEPENDENCE_REVIEW') process.exitCode = 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main()
  } catch (error) {
    const code = typeof error?.code === 'string' && /^M1B_PREFLIGHT_[A-Z0-9_:-]+$/.test(error.code)
      ? error.code
      : 'M1B_PREFLIGHT_ERROR'
    process.stderr.write(JSON.stringify({ status: 'BLOCKED', code }, null, 2) + '\n')
    process.exitCode = 1
  }
}