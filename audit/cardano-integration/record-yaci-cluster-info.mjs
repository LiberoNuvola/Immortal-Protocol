import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

export const DEFAULT_YACI_ADMIN_API_URL =
  'http://127.0.0.1:10000/local-cluster/api/admin/devnet'

export function validateYaciClusterInfo(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('YACI_CLUSTER_INFO_INVALID_OBJECT')
  }

  if (!Number.isSafeInteger(value.startTime) || value.startTime < 0) {
    throw new Error('YACI_CLUSTER_INFO_INVALID_START_TIME')
  }

  if (!Number.isSafeInteger(value.epochLength) || value.epochLength <= 0) {
    throw new Error('YACI_CLUSTER_INFO_INVALID_EPOCH_LENGTH')
  }

  if (typeof value.slotLength !== 'number' ||
      !Number.isFinite(value.slotLength) ||
      value.slotLength <= 0) {
    throw new Error('YACI_CLUSTER_INFO_INVALID_SLOT_LENGTH')
  }

  if (value.protocolMagic !== undefined &&
      (!Number.isSafeInteger(value.protocolMagic) || value.protocolMagic < 0)) {
    throw new Error('YACI_CLUSTER_INFO_INVALID_PROTOCOL_MAGIC')
  }

  return {
    startTime: value.startTime,
    epochLength: value.epochLength,
    slotLength: value.slotLength,
    protocolMagic: value.protocolMagic ?? null,
    era: typeof value.era === 'string' ? value.era : null,
    nodeMode: typeof value.nodeMode === 'string' ? value.nodeMode : null,
  }
}

export function formatYaciTimingInfo(info) {
  const validated = validateYaciClusterInfo(info)
  return [
    '[💡 Slot Length] ' + String(validated.slotLength) + ' sec',
    '[💡 Start Time] ' + String(validated.startTime),
    '[💡 Epoch Length] ' + String(validated.epochLength),
    '',
  ].join('\n')
}

export async function recordYaciClusterInfo({
  evidenceDir,
  endpoint = DEFAULT_YACI_ADMIN_API_URL,
  fetchImpl = globalThis.fetch,
  attempts = 45,
  retryDelayMs = 1000,
  requestTimeoutMs = 5000,
  now = () => new Date(),
}) {
  if (typeof fetchImpl !== 'function') throw new Error('YACI_ADMIN_FETCH_UNAVAILABLE')
  if (!Number.isInteger(attempts) || attempts < 1) throw new Error('YACI_ADMIN_ATTEMPTS_INVALID')

  let captured
  let lastError = 'YACI_ADMIN_CLUSTER_INFO_UNAVAILABLE'
  const readinessEndpoint = endpoint.endsWith('/') ? endpoint + 'status' : endpoint + '/status'

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const readinessResponse = await fetchImpl(readinessEndpoint, {
        headers: { accept: 'text/plain, application/json' },
        signal: AbortSignal.timeout(requestTimeoutMs),
      })

      if (!readinessResponse.ok) {
        lastError = 'YACI_ADMIN_READINESS_HTTP_' + readinessResponse.status
        if (attempt < attempts && retryDelayMs > 0) await sleep(retryDelayMs)
        continue
      }

      const readinessBody = (await readinessResponse.text()).trim()
      const readinessStatus = readinessBody.replace(/^"(.*)"$/, '$1')
      if (readinessStatus !== 'initialized') {
        lastError = 'YACI_ADMIN_DEVNET_NOT_INITIALIZED'
        if (attempt < attempts && retryDelayMs > 0) await sleep(retryDelayMs)
        continue
      }

      const response = await fetchImpl(endpoint, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(requestTimeoutMs),
      })

      if (!response.ok) {
        lastError = 'YACI_ADMIN_HTTP_' + response.status
      } else {
        const rawBody = Buffer.from(await response.arrayBuffer())
        let parsed
        try {
          parsed = JSON.parse(rawBody.toString('utf8'))
        } catch {
          throw new Error('YACI_ADMIN_CLUSTER_INFO_INVALID_JSON')
        }

        captured = {
          rawBodySha256: createHash('sha256').update(rawBody).digest('hex'),
          rawBodyBytes: rawBody.length,
          rawBody,
          info: validateYaciClusterInfo(parsed),
          httpStatus: response.status,
          contentType: response.headers.get('content-type'),
        }
        break
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : 'YACI_ADMIN_REQUEST_FAILED'
    }

    if (attempt < attempts && retryDelayMs > 0) await sleep(retryDelayMs)
  }

  if (!captured) throw new Error(lastError)

  const outputDir = resolve(evidenceDir ?? 'audit/yaci-evidence')
  await mkdir(outputDir, { recursive: true })

  const timingText = formatYaciTimingInfo(captured.info)
  const timingFile = resolve(outputDir, 'yaci-devkit-info.txt')
  const sourceFile = resolve(outputDir, 'yaci-cluster-info-source.json')
  const rawResponseFile = resolve(outputDir, 'yaci-cluster-info-raw.json')

  const sourceEvidence = {
    schema: 'IMMORTAL-YACI-CLUSTER-TIMING-SOURCE-v1',
    source: {
      kind: 'Yaci DevKit admin API ClusterInfo GET',
      endpoint,
      readinessEndpoint,
      readinessStatus: 'initialized',
      httpStatus: captured.httpStatus,
      contentType: captured.contentType,
      rawResponseSha256: captured.rawBodySha256,
      rawResponseBytes: captured.rawBodyBytes,
      rawResponseFile: 'yaci-cluster-info-raw.json',
    },
    capturedAt: now().toISOString(),
    clusterInfo: captured.info,
    compatibilityRendering: {
      file: 'yaci-devkit-info.txt',
      format: 'Yaci DevKit labelled timing fields retained for the P2.8 typed packet decoder',
    },
  }

  await writeFile(timingFile, timingText, 'utf8')
  await writeFile(rawResponseFile, captured.rawBody)
  await writeFile(sourceFile, JSON.stringify(sourceEvidence, null, 2) + '\n', 'utf8')

  return {
    status: 'YACI_CLUSTER_TIMING_CAPTURED',
    endpoint,
    sourceResponseSha256: captured.rawBodySha256,
    timingFile: 'yaci-devkit-info.txt',
    sourceFile: 'yaci-cluster-info-source.json',
    rawResponseFile: 'yaci-cluster-info-raw.json',
    startTime: captured.info.startTime,
    epochLength: captured.info.epochLength,
    slotLength: captured.info.slotLength,
  }
}

const isMain = process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (isMain) {
  try {
    const result = await recordYaciClusterInfo({
      evidenceDir: process.argv[2] ?? 'audit/yaci-evidence',
      endpoint: process.env.YACI_ADMIN_API_URL ?? DEFAULT_YACI_ADMIN_API_URL,
    })
    process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  } catch (error) {
    const code = error instanceof Error ? error.message : 'YACI_CLUSTER_TIMING_CAPTURE_FAILED'
    process.stderr.write(code + '\n')
    process.exitCode = 1
  }
}
