import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { assertNoSecretMaterial, sanitizeEvidenceDirectory, sanitizeText } from './sanitize-yaci-logs.mjs'

test('redacts Yaci mnemonic and payment/staking key lines, including ANSI-colored labels', () => {
  const sample = [
    '\u001b[1;36mMnemonic\u001b[0m       : alpha beta gamma delta epsilon zeta',
    '\u001b[1;36mPayment Key\u001b[0m    : ed25519e_sk1paymentsecretvalue',
    '\u001b[1;36mStaking Key\u001b[0m    : ed25519e_sk1stakingsecretvalue',
    'ordinary startup line',
  ].join('\n')

  const result = sanitizeText(sample)
  assert.equal(result.redactedLines, 3)
  assert.equal(result.redactedTokens, 0)
  assert.equal(result.text.includes('alpha beta gamma'), false)
  assert.equal(result.text.includes('ed25519e_sk'), false)
  assert.equal(result.text.includes('ordinary startup line'), true)
  assertNoSecretMaterial(result.text)
})

test('redacts a private-key token even when it appears without a key label', () => {
  const result = sanitizeText('diagnostic payload ed25519e_sk1unlabelledsecret')
  assert.equal(result.redactedTokens, 1)
  assert.equal(result.text.includes('ed25519e_sk'), false)
  assertNoSecretMaterial(result.text)
})

test('sanitizes text evidence recursively while leaving binary CBOR untouched', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'yaci-evidence-sanitize-'))
  try {
    const nested = path.join(root, 'nested')
    await mkdir(nested)
    const logPath = path.join(root, 'yaci.log')
    const jsonPath = path.join(nested, 'wallet.json')
    const binaryPath = path.join(root, 'tx.cbor')

    await writeFile(logPath, 'Mnemonic: alpha beta gamma\nPayment Key: ed25519e_sk1secret\n')
    await writeFile(jsonPath, '{"mnemonic":"one two three","status":"ok"}\n')
    await writeFile(binaryPath, Buffer.from([0x00, 0x01, 0xff, 0x00]))

    const result = await sanitizeEvidenceDirectory(root)
    assert.equal(result.status, 'YACI_EVIDENCE_SANITIZED')
    assert.equal(result.filesScanned, 2)
    assert.equal(result.redactedLines, 3)
    assert.equal((await readFile(logPath, 'utf8')).includes('alpha beta gamma'), false)
    assert.equal((await readFile(jsonPath, 'utf8')).includes('one two three'), false)
    assert.deepEqual(await readFile(binaryPath), Buffer.from([0x00, 0x01, 0xff, 0x00]))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

test('fails closed on a residual private-key marker', () => {
  assert.throws(() => assertNoSecretMaterial('leaked ed25519e_sk1secret'), /REDACTION_INCOMPLETE/)
})
