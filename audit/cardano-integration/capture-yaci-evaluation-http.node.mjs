import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { createYaciEvaluationCaptureFetch } from './capture-yaci-evaluation-http.mjs'

test('captures status and body for the Yaci evaluation endpoint without consuming the caller response', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'yaci-eval-capture-'))
  const captureFile = path.join(tempDir, 'capture.jsonl')
  const body = JSON.stringify({
    status: 400,
    error: 'Bad Request',
    message: '{"result":{"EvaluationFailure":{"reason":"diagnostic"}}}',
  })
  const expectedHash = createHash('sha256').update(Buffer.from(body)).digest('hex')

  try {
    const wrappedFetch = createYaciEvaluationCaptureFetch({
      captureFile,
      now: () => new Date('2026-12-24T07:00:00.000Z'),
      fetchImpl: async (input, init) => {
        assert.equal(String(input), 'http://127.0.0.1:8080/api/v1/utils/txs/evaluate/utxos')
        assert.equal(init.method, 'POST')
        return new Response(body, {
          status: 400,
          headers: { 'content-type': 'application/json' },
        })
      },
    })

    const response = await wrappedFetch(
      'http://127.0.0.1:8080/api/v1/utils/txs/evaluate/utxos',
      { method: 'POST', body: 'transaction-cbor-is-not-captured' },
    )
    assert.equal(response.status, 400)
    assert.equal(await response.text(), body)

    const [line] = (await readFile(captureFile, 'utf8')).trim().split('\n')
    const record = JSON.parse(line)
    assert.equal(record.capturedAt, '2026-12-24T07:00:00.000Z')
    assert.equal(record.method, 'POST')
    assert.equal(record.endpointPath, '/api/v1/utils/txs/evaluate/utxos')
    assert.equal(record.response.status, 400)
    assert.equal(record.response.bodySha256, expectedHash)
    assert.equal(record.response.bodyText, body)
    assert.equal(JSON.stringify(record).includes('transaction-cbor-is-not-captured'), false)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})

test('does not capture unrelated provider requests', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'yaci-eval-capture-unrelated-'))
  const captureFile = path.join(tempDir, 'capture.jsonl')

  try {
    const wrappedFetch = createYaciEvaluationCaptureFetch({
      captureFile,
      fetchImpl: async () => new Response('[]', { status: 200 }),
    })

    const response = await wrappedFetch('http://127.0.0.1:8080/api/v1/epochs/latest')
    assert.equal(response.status, 200)
    await assert.rejects(readFile(captureFile, 'utf8'), { code: 'ENOENT' })
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})
