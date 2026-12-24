import { createHash } from 'node:crypto'
import { appendFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const DEFAULT_CAPTURE_FILE = 'audit/yaci-evidence/yaci-evaluation-http-captures.jsonl'
const TARGET_SUFFIX = '/utils/txs/evaluate/utxos'
const MAX_CAPTURE_BYTES = 32 * 1024

function requestUrl(input) {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  if (input && typeof input.url === 'string') return input.url
  return String(input)
}

/**
 * Wrap fetch without changing the response returned to Lucid.
 * Only the Yaci Store transaction-evaluation endpoint is recorded.
 * Request bodies, wallet data and transaction CBOR are deliberately not stored.
 */
export function createYaciEvaluationCaptureFetch({
  fetchImpl = globalThis.fetch,
  captureFile = DEFAULT_CAPTURE_FILE,
  now = () => new Date(),
  onCaptureError = () => {},
} = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function')

  const outputPath = resolve(captureFile)

  return async function yaciEvaluationCaptureFetch(input, init) {
    const response = await fetchImpl(input, init)

    let url
    try {
      url = new URL(requestUrl(input))
    } catch {
      return response
    }

    if (!url.pathname.endsWith(TARGET_SUFFIX)) return response

    try {
      const bodyText = await response.clone().text()
      const bodyBytes = Buffer.from(bodyText, 'utf8')
      const bodyTextBounded = bodyBytes.subarray(0, MAX_CAPTURE_BYTES).toString('utf8')

      const record = {
        schema: 'IMMORTAL-YACI-EVALUATION-HTTP-CAPTURE-v1',
        capturedAt: now().toISOString(),
        method: (init?.method ?? input?.method ?? 'GET').toUpperCase(),
        endpointPath: url.pathname,
        query: url.search,
        response: {
          status: response.status,
          statusText: response.statusText,
          ok: response.ok,
          contentType: response.headers.get('content-type'),
          bodySha256: createHash('sha256').update(bodyBytes).digest('hex'),
          bodyBytes: bodyBytes.length,
          bodyTruncated: bodyBytes.length > MAX_CAPTURE_BYTES,
          bodyText: bodyTextBounded,
        },
      }

      await mkdir(dirname(outputPath), { recursive: true })
      await appendFile(outputPath, JSON.stringify(record) + '\n', 'utf8')

      process.stdout.write(JSON.stringify({
        diagnostic: 'YACI_EVALUATION_HTTP_CAPTURED',
        status: response.status,
        bodyBytes: bodyBytes.length,
        bodySha256: record.response.bodySha256,
        bodyTruncated: record.response.bodyTruncated,
      }) + '\n')
    } catch (error) {
      const safeMessage = error instanceof Error ? error.message : 'unknown capture error'
      try {
        onCaptureError(safeMessage)
      } catch {
        // Diagnostic reporting must not change provider semantics.
      }
      process.stderr.write('YACI_EVALUATION_HTTP_CAPTURE_WRITE_FAILED\n')
    }

    return response
  }
}

export function installYaciEvaluationResponseCapture({
  captureFile = process.env.YACI_EVALUATION_CAPTURE_FILE ?? DEFAULT_CAPTURE_FILE,
} = {}) {
  const originalFetch = globalThis.fetch
  if (typeof originalFetch !== 'function') throw new Error('GLOBAL_FETCH_UNAVAILABLE')
  globalThis.fetch = createYaciEvaluationCaptureFetch({ fetchImpl: originalFetch, captureFile })
  return () => {
    globalThis.fetch = originalFetch
  }
}

installYaciEvaluationResponseCapture()
