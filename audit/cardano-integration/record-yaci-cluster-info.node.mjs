import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  formatYaciTimingInfo,
  recordYaciClusterInfo,
  validateYaciClusterInfo,
} from './record-yaci-cluster-info.mjs'

const validInfo = {
  startTime: 1790000000,
  epochLength: 600,
  slotLength: 0.2,
  protocolMagic: 42,
  era: 'Conway',
  nodeMode: 'COMPANION',
}

test('retains exact fractional slot length and decoder labels', () => {
  assert.equal(
    formatYaciTimingInfo(validInfo),
    '[💡 Slot Length] 0.2 sec\n[💡 Start Time] 1790000000\n[💡 Epoch Length] 600\n',
  )
})

test('rejects invalid timing fields rather than synthesizing defaults', () => {
  assert.throws(
    () => validateYaciClusterInfo({ ...validInfo, slotLength: 0 }),
    /YACI_CLUSTER_INFO_INVALID_SLOT_LENGTH/,
  )
  assert.throws(
    () => validateYaciClusterInfo({ ...validInfo, startTime: Number.MAX_SAFE_INTEGER + 1 }),
    /YACI_CLUSTER_INFO_INVALID_START_TIME/,
  )
  assert.throws(
    () => validateYaciClusterInfo({ ...validInfo, epochLength: 0 }),
    /YACI_CLUSTER_INFO_INVALID_EPOCH_LENGTH/,
  )
})

test('captures the admin response digest and writes parser-compatible evidence', async () => {
  const evidenceDir = await mkdtemp(path.join(os.tmpdir(), 'yaci-cluster-info-'))
  const rawBody = Buffer.from(JSON.stringify(validInfo))
  const expectedDigest = createHash('sha256').update(rawBody).digest('hex')
  const fixedTime = new Date('2026-12-24T07:00:00.000Z')

  try {
    const result = await recordYaciClusterInfo({
      evidenceDir,
      endpoint: 'http://127.0.0.1:10000/local-cluster/api/admin/devnet',
      attempts: 1,
      fetchImpl: async (url, options) => {
        if (url.endsWith('/status')) {
          assert.equal(url, 'http://127.0.0.1:10000/local-cluster/api/admin/devnet/status')
          assert.equal(options.headers.accept, 'text/plain, application/json')
          return new Response('"initialized"', { status: 200 })
        }

        assert.equal(url, 'http://127.0.0.1:10000/local-cluster/api/admin/devnet')
        assert.equal(options.headers.accept, 'application/json')
        return new Response(rawBody, {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      },
      now: () => fixedTime,
    })

    const timing = await readFile(path.join(evidenceDir, 'yaci-devkit-info.txt'), 'utf8')
    const rawResponse = await readFile(path.join(evidenceDir, 'yaci-cluster-info-raw.json'))
    const source = JSON.parse(await readFile(path.join(evidenceDir, 'yaci-cluster-info-source.json'), 'utf8'))

    assert.equal(result.status, 'YACI_CLUSTER_TIMING_CAPTURED')
    assert.equal(timing, formatYaciTimingInfo(validInfo))
    assert.equal(source.source.rawResponseSha256, expectedDigest)
    assert.equal(source.source.rawResponseBytes, rawBody.length)
    assert.deepEqual(rawResponse, rawBody)
    assert.equal(source.source.rawResponseFile, 'yaci-cluster-info-raw.json')
    assert.equal(source.source.readinessEndpoint, 'http://127.0.0.1:10000/local-cluster/api/admin/devnet/status')
    assert.equal(source.source.readinessStatus, 'initialized')
    assert.equal(source.capturedAt, fixedTime.toISOString())
    assert.equal(source.clusterInfo.slotLength, 0.2)
    assert.equal(source.clusterInfo.startTime, 1790000000)
  } finally {
    await rm(evidenceDir, { recursive: true, force: true })
  }
})

test('does not capture timing until Yaci reports an initialized devnet', async () => {
  const evidenceDir = await mkdtemp(path.join(os.tmpdir(), 'yaci-cluster-readiness-'))
  let statusCalls = 0
  let infoCalls = 0

  try {
    await recordYaciClusterInfo({
      evidenceDir,
      attempts: 2,
      retryDelayMs: 0,
      fetchImpl: async (url) => {
        if (url.endsWith('/status')) {
          statusCalls += 1
          return new Response(statusCalls === 1 ? '"starting"' : '"initialized"', { status: 200 })
        }

        infoCalls += 1
        return new Response(JSON.stringify(validInfo), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      },
    })

    assert.equal(statusCalls, 2)
    assert.equal(infoCalls, 1)
  } finally {
    await rm(evidenceDir, { recursive: true, force: true })
  }
})
